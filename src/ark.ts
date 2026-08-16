// 方舟调用封装：见 CONTEXT.md「Ark」「归一化错误」。
// 走火山方舟 Coding Plan 的 OpenAI 兼容 Responses API，构造 caption / OCR 两套 prompt 模板；
// 上游错误归一化为稳定类别，不原样透传；返回纯文本。

import OpenAI from 'openai';
import type { ImageBlock } from './image.js';
import { ImageInputError } from './image.js';
import type { Config } from './config.js';

export type UnderstandMode = 'caption' | 'ocr';

// 归一化错误类别。
export type ErrorCategory =
  | 'auth' // 鉴权失败（key 无效/缺失）
  | 'rate_limit' // 限流
  | 'upstream_unavailable' // 上游不可用（5xx / 网络）
  | 'bad_request' // 上游拒绝请求（如不支持的图）
  | 'image_input' // 本地输入处理失败
  | 'unknown';

export class ArkError extends Error {
  category: ErrorCategory;
  constructor(category: ErrorCategory, message: string) {
    super(message);
    this.name = 'ArkError';
    this.category = category;
  }
}

const PROMPTS: Record<UnderstandMode, { system: string; user: string }> = {
  caption: {
    system:
      'You are a vision assistant. Describe the image in natural language. ' +
      'You may naturally mention any text visible in the image, but you are not required to transcribe it verbatim.',
    user: 'Describe this image.',
  },
  // OCR：强制只输出识别到的文字本身，零结构、无前缀、无描述（见 CONTEXT.md「OCR」）。
  ocr: {
    system:
      'You perform OCR. Output ONLY the text recognized in the image, verbatim. ' +
      'Do not add descriptions, prefixes, quotes, or explanations. ' +
      'Do NOT wrap the output in markdown code fences (no ```). ' +
      'Do NOT output any image URLs, markdown image syntax, or links. ' +
      'If multiple text regions exist, preserve their reading order, separated by newlines. ' +
      'If no text is present, output nothing.',
    user: 'Extract all text from this image.',
  },
};

export interface UnderstandParams {
  client: OpenAI;
  config: Config;
  image: ImageBlock;
  mode: UnderstandMode;
  /** caption 模式下的额外指引；OCR 忽略。 */
  prompt?: string;
}

/** 调用方舟并返回纯文本产出。失败抛 ArkError（已归一化）。 */
export async function understand({
  client,
  config,
  image,
  mode,
  prompt,
}: UnderstandParams): Promise<string> {
  const tpl = PROMPTS[mode];
  const userText = mode === 'caption' && prompt ? prompt : tpl.user;

  let response;
  try {
    response = await client.responses.create({
      model: config.model,
      max_output_tokens: 4096,
      instructions: tpl.system,
      input: [
        {
          role: 'user',
          content: [
            image,
            { type: 'input_text', text: userText },
          ],
        },
      ],
    });
  } catch (e) {
    throw normalizeUpstreamError(e);
  }

  const text = extractText(response);

  // 未完成状态（如被截断）仅作软提示，不阻断返回。
  const status = (response as { status?: string }).status;
  const reason = (response as { incomplete_details?: { reason?: string } }).incomplete_details?.reason;
  if (status === 'incomplete' && reason === 'max_output_tokens') {
    return text + '\n[truncated]';
  }
  return text;
}

/** 从 Responses API 的 output 结构里拼出纯文本。 */
function extractText(response: unknown): string {
  const r = response as {
    output_text?: string;
    output?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  // openai SDK 提供聚合属性 output_text 时直接用。
  if (typeof r.output_text === 'string' && r.output_text.length > 0) {
    return r.output_text;
  }
  // 兜底：遍历 output 里的 message 项，取 output_text 内容。
  return (r.output ?? [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .filter((c) => c.type === 'output_text' && typeof c.text === 'string')
    .map((c) => c.text as string)
    .join('');
}

/** 把上游 SDK 错误归一化为稳定类别，不回显敏感细节。 */
function normalizeUpstreamError(e: unknown): ArkError {
  // 本地输入错误直接透传类别。
  if (e instanceof ImageInputError) {
    return new ArkError('image_input', e.message);
  }

  // openai SDK 错误：status 字段标明上游 HTTP 状态；连接错误无 status。
  const err = e as { status?: number; message?: string };
  const status = err.status;

  if (status === 401 || status === 403) {
    return new ArkError('auth', 'Authentication failed. Check that ARK_API_KEY is valid.');
  }
  if (status === 429) {
    return new ArkError('rate_limit', 'Rate limited by Volcano Ark. Retry after a moment.');
  }
  if (status !== undefined && status >= 500) {
    return new ArkError('upstream_unavailable', `Volcano Ark returned ${status}. Retry later.`);
  }
  if (status !== undefined && status >= 400) {
    return new ArkError('bad_request', `Volcano Ark rejected the request (${status}). Check image format/size and model name.`);
  }
  if (status === undefined) {
    return new ArkError('upstream_unavailable', `Cannot reach Volcano Ark: ${err.message ?? 'network error'}`);
  }
  return new ArkError('unknown', err.message ?? String(e));
}
