// MCP 服务端入口：见 CONTEXT.md 与 ADR-0001。
// Node + TypeScript，stdio 传输。注册两个工具：describe_image、extract_text。
// 工具失败以结构化 MCP 错误返回（isError: true），分类、友好、不回显敏感细节。

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import OpenAI from 'openai';
import { loadConfig } from './config.js';
import { resolveImageBlock, ImageInputError } from './image.js';
import { understand, ArkError } from './ark.js';

const config = loadConfig();

const client = new OpenAI({
  apiKey: config.apiKey,
  baseURL: config.baseURL,
});

const server = new McpServer({
  name: 'doubao-seed-image-recognition-mcp',
  version: '0.1.0',
});

// 两个工具共享的图片输入 schema：image_url 与 image_path 二选一。
const imageInputSchema = {
  image_url: z.string().optional().describe('Public URL of the image. The server forwards it to Volcano Ark; fetch success depends on Ark/network.'),
  image_path: z.string().optional().describe('Absolute or relative path to a local image file (png/jpg/jpeg/webp/gif). The server reads and base64-encodes it.'),
};

/** 把任意失败转成结构化 MCP 错误结果（isError: true）。 */
function errorResult(category: string, message: string) {
  // 加 [category] 前缀便于客户端识别类别；不回显密钥等敏感细节。
  return {
    content: [{ type: 'text' as const, text: `[${category}] ${message}` }],
    isError: true,
  };
}

function handleError(e: unknown) {
  if (e instanceof ArkError) {
    return errorResult(e.category, e.message);
  }
  if (e instanceof ImageInputError) {
    return errorResult('image_input', e.message);
  }
  const msg = e instanceof Error ? e.message : String(e);
  return errorResult('unknown', msg);
}

// ---- describe_image：caption 自然叙述，可接受额外 prompt 指引 ----
server.registerTool(
  'describe_image',
  {
    title: 'Describe image',
    description:
      'Understand an image and return a natural-language description of its content (caption). ' +
      'May naturally mention text visible in the image but does not guarantee verbatim transcription. ' +
      'Pass an optional `prompt` to guide what to focus on. Provide exactly one of `image_url` or `image_path`.',
    inputSchema: z.object({
      ...imageInputSchema,
      prompt: z.string().optional().describe('Optional guidance for what to focus on in the description.'),
    }),
  },
  async ({ image_url, image_path, prompt }) => {
    try {
      const image = await resolveImageBlock({ image_url, image_path });
      const text = await understand({ client, config, image, mode: 'caption', prompt });
      return { content: [{ type: 'text' as const, text }] };
    } catch (e) {
      return handleError(e);
    }
  },
);

// ---- extract_text：OCR，只返回识别到的文字本身 ----
server.registerTool(
  'extract_text',
  {
    title: 'Extract text (OCR)',
    description:
      'Recognize and extract text from an image (OCR). Returns ONLY the recognized text, verbatim, ' +
      'with no descriptions or prefixes (program-friendly). Provide exactly one of `image_url` or `image_path`.',
    inputSchema: z.object(imageInputSchema),
  },
  async ({ image_url, image_path }) => {
    try {
      const image = await resolveImageBlock({ image_url, image_path });
      const text = await understand({ client, config, image, mode: 'ocr' });
      return { content: [{ type: 'text' as const, text }] };
    } catch (e) {
      return handleError(e);
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[doubao-mcp] Server running on stdio.');
}

main().catch((error) => {
  console.error('[doubao-mcp] Fatal error in main():', error);
  process.exit(1);
});
