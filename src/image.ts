// 图片输入处理：见 CONTEXT.md「Image Input」。
// 接受 image_url 或 image_path 二选一；本地文件读取并 base64 编码成 data URL；
// 由扩展名推断 media_type，magic bytes 兜底；不支持的格式抛错。

import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Responses API input_image 支持的图片 media type。
export type SupportedMediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const SUPPORTED: Record<string, SupportedMediaType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

// magic bytes -> media_type，扩展名缺失/可疑时兜底。
const MAGIC: Array<{ bytes: number[]; mediaType: SupportedMediaType }> = [
  { bytes: [0x89, 0x50, 0x4e, 0x47], mediaType: 'image/png' },
  { bytes: [0xff, 0xd8, 0xff], mediaType: 'image/jpeg' },
  { bytes: [0x52, 0x49, 0x46, 0x46], mediaType: 'image/webp' }, // RIFF（webp 容器）
  { bytes: [0x47, 0x49, 0x46, 0x38], mediaType: 'image/gif' }, // GIF8
];

// Responses API 的图片输入块：image_url 为公网 URL 或 data URL；detail 固定 auto。
export type ImageBlock = { type: 'input_image'; image_url: string; detail: 'auto' };

export class ImageInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageInputError';
  }
}

function sniffMediaType(buf: Buffer): SupportedMediaType | null {
  for (const m of MAGIC) {
    if (m.bytes.every((b, i) => buf[i] === b)) return m.mediaType;
  }
  return null;
}

/**
 * 把图片输入解析成 Responses API 兼容的 input_image 内容块。
 * - image_url：公网 URL，透传给方舟，拉取成败由方舟决定（见 CONTEXT.md，失败抛回客户端）。
 * - image_path：本地路径，读取并 base64 编码成 data URL。
 */
export async function resolveImageBlock(input: {
  image_url?: string;
  image_path?: string;
}): Promise<ImageBlock> {
  const hasUrl = input.image_url !== undefined && input.image_url !== '';
  const hasPath = input.image_path !== undefined && input.image_path !== '';

  if (!hasUrl && !hasPath) {
    throw new ImageInputError(
      'No image provided. Pass exactly one of `image_url` or `image_path`.',
    );
  }
  if (hasUrl && hasPath) {
    throw new ImageInputError(
      'Ambiguous input: provide only one of `image_url` or `image_path`, not both.',
    );
  }

  // URL 模式：透传，服务端不抓取。
  if (hasUrl) {
    return { type: 'input_image', image_url: input.image_url as string, detail: 'auto' };
  }

  // 本地路径模式：信任客户端传入的路径，不做范围限制（见 CONTEXT.md）。
  const filePath = input.image_path as string;
  let buf: Buffer;
  try {
    buf = await readFile(filePath);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new ImageInputError(`Cannot read image file "${filePath}": ${msg}`);
  }

  // media_type：先扩展名，再 magic bytes 兜底。
  const ext = path.extname(filePath).slice(1).toLowerCase();
  let mediaType: SupportedMediaType | undefined = SUPPORTED[ext];
  if (!mediaType) {
    mediaType = sniffMediaType(buf) ?? undefined;
  }
  if (!mediaType) {
    throw new ImageInputError(
      `Unsupported image format for "${filePath}". Supported: png, jpg, jpeg, webp, gif.`,
    );
  }

  return {
    type: 'input_image',
    image_url: `data:${mediaType};base64,${buf.toString('base64')}`,
    detail: 'auto',
  };
}
