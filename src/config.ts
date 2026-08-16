// 启动时读取的环境配置。见 CONTEXT.md「配置变量」。

// 火山方舟 Coding Plan 的 OpenAI 兼容端点（支持 Responses API）。
const DEFAULT_BASE_URL = 'https://ark.cn-beijing.volces.com/api/coding/v3';
// 视觉模型用 doubao-seed-2.1-turbo（Coding Plan 内可用的多模态模型，支持图片输入）。
const DEFAULT_MODEL = 'doubao-seed-2.1-turbo';

export interface Config {
  apiKey: string;
  baseURL: string;
  model: string;
}

export function loadConfig(): Config {
  const apiKey = process.env.ARK_API_KEY;
  if (!apiKey) {
    // 启动即失败：缺 key 无法调用方舟。报错走 stderr，避免污染 stdio 协议通道。
    console.error('[doubao-mcp] Fatal: ARK_API_KEY environment variable is not set.');
    console.error('[doubao-mcp] Set it in your MCP client config (e.g. Claude Code global settings.json env block).');
    process.exit(1);
  }

  return {
    apiKey,
    baseURL: process.env.ARK_BASE_URL || DEFAULT_BASE_URL,
    model: process.env.ARK_MODEL || DEFAULT_MODEL,
  };
}
