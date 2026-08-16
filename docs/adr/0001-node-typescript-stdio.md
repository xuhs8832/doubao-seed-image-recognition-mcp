# ADR-0001: Node + TypeScript + stdio 传输

日期：2026-08-16
状态：已接受

## 背景

本插件需要以 MCP server 形式向 Claude Code 暴露图片理解工具。需要选定运行时、语言、传输方式与上游调用方式。

## 决策

- **运行时/语言**：Node.js ≥ 20 + TypeScript。与宿主 Claude Code 生态一致，`@modelcontextprotocol/sdk` 一等支持。
- **传输**：stdio。Claude Code 插件的 `mcpServers` 以子进程方式拉起 server，stdio 最简单可靠；无 HTTP 端口占用、无鉴权开销。日志一律走 stderr，避免污染 stdio 协议通道。
- **分发**：esbuild 打包成自包含 `dist/index.cjs`（CJS、target node20），随仓库提交。目标机器无需 `npm install`，`node dist/index.cjs` 即可启动。
- **上游调用**：火山方舟 Coding Plan 的 OpenAI 兼容端点（支持 Responses API），用官方 `openai` SDK 的 `client.responses.create`；图片以 `input_image` 内容块传入（公网 URL 透传，本地文件编码为 data URL）。

## 后果

- 单文件分发改动时要记得重新构建并提交 `dist/`（`npm run release`）。
- Responses API 的图片输入能力以端点实际支持为准；若日后切换标准 `/api/v3` 端点，仅需覆盖 `ARK_BASE_URL`，代码层可复用 Chat Completions 之外无其他耦合。
