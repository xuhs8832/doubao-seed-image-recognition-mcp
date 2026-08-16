# Doubao Seed Image Recognition MCP

一个 MCP 服务端，将火山方舟（Volcano Ark）豆包多模态模型的图片理解能力以 MCP 工具形式暴露给 MCP 客户端（如 Claude Code）。

## Language

**Image Understanding (图片理解)**:
模型对单张图片产出的自然语言描述，包含内容描述与图内文字两类产出。
_Avoid_: vision, recognition, image analysis

**Caption (图片内容描述)**:
对图片整体内容的自然语言叙述，回答"图里有什么"；可自然提及图内文字，但不保证逐字完整。
_Avoid_: description, summarization

**OCR (图内文字)**:
从图片中识别并提取文字，**只返回识别到的文字本身**，不含任何描述或前缀（程序友好，供下游消费）。
_Avoid_: text extraction, transcription

**Ark (火山方舟)**:
字节跳动的模型推理服务平台。本项目用其 **Coding Plan** 订阅的 API Key，走 OpenAI 兼容的 **Responses API**（`/responses`）。

**Ark Endpoint**:
火山方舟 Coding Plan 的公网接入地址 `https://ark.cn-beijing.volces.com/api/coding/v3`，OpenAI 兼容协议。鉴权用 API Key（OpenAI 风格 `Authorization: Bearer`，由 SDK 自动处理）。

**Doubao Model**:
本项目调用的多模态大模型，**模型名 `doubao-seed-2.1-turbo`**（Coding Plan 内可用，支持图片输入）。可通过 `ARK_MODEL` 覆盖。

**describe_image (图片描述工具)**:
MCP 工具。输入图片（`image_url` 或 `image_path` 二选一）与可选 `prompt` 额外指引；产出 Caption 形态的自然语言叙述。

**extract_text (文字提取工具)**:
MCP 工具。输入图片（`image_url` 或 `image_path` 二选一）；产出 OCR 形态的纯文本字符串，零结构、不标语种、不含描述前缀。

**Image Input (图片输入)**:
工具接受的图片来源，`image_url`（公网 URL，服务端透传给方舟，拉取成败由方舟决定，失败抛回客户端）与 `image_path`（本地文件路径，服务端读取并 base64 编码成 data URL，读失败抛回客户端）二选一。服务端信任客户端传入的路径，不做范围限制；由扩展名推断 media_type，magic bytes 兜底校验，不支持的格式抛错；不设大小上限。

**配置变量**:
启动时读取的三个环境变量--`ARK_API_KEY`（必需，缺失则启动失败）、`ARK_BASE_URL`（默认 `https://ark.cn-beijing.volces.com/api/coding/v3`）、`ARK_MODEL`（默认 `doubao-seed-2.1-turbo`）。

**归一化错误**:
工具失败时以结构化 MCP 错误抛出，按类别区分（鉴权 / 文件 / 格式 / 上游不可用 / 限流 等），信息友好可操作但不回显敏感细节；方舟上游错误归一化映射为稳定类别，不原样透传。
