/**
 * Google Gemini provider
 *
 * 适配 Generative Language API 的 streamGenerateContent（SSE）。与 OpenAI 的差异：
 * - 角色为 user/model；system 走独立 systemInstruction 字段
 * - 消息为 contents[].parts[]；工具结果以 functionResponse part 回灌
 * - 流式返回 candidates[0].content.parts[]，含 text 或 functionCall（args 为对象）
 * - 无原生 tool_call id，这里按序合成，便于回灌对应
 */
import type { Message, ModelConfig, ToolCall } from '../types'
import type { ChatDelta, ChatOptions, ToolDef } from './index'
import { parseSSE, assertStreamOk, fetchWithRetry } from './sse'

/** Gemini part（请求体用） */
type GeminiPart =
  | { text: string }
  | { functionCall: { name: string; args: unknown } }
  | { functionResponse: { name: string; response: { content: string } } }

/** Gemini 内容回合 */
interface GeminiContent {
  role: 'user' | 'model'
  parts: GeminiPart[]
}

/** Gemini 流式响应块的最小结构 */
interface GeminiStreamChunk {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; functionCall?: { name?: string; args?: unknown } }> }
  }>
}

/**
 * 把内部消息拆为 systemInstruction 文本与 Gemini contents
 * @param messages 内部消息
 */
function toGeminiContents(messages: Message[]): { system: string; contents: GeminiContent[] } {
  const systemParts: string[] = []
  const contents: GeminiContent[] = []

  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content)
    } else if (m.role === 'tool') {
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: m.toolName ?? 'tool', response: { content: m.content } } }]
      })
    } else if (m.role === 'assistant') {
      const parts: GeminiPart[] = []
      if (m.content) parts.push({ text: m.content })
      for (const t of m.toolCalls ?? []) {
        let args: unknown = {}
        try {
          args = t.arguments ? JSON.parse(t.arguments) : {}
        } catch {
          args = {}
        }
        parts.push({ functionCall: { name: t.name, args } })
      }
      contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] })
    } else {
      contents.push({ role: 'user', parts: [{ text: m.content }] })
    }
  }

  return { system: systemParts.join('\n\n'), contents }
}

/** 把工具定义转为 Gemini functionDeclarations */
function toGeminiTools(tools: ToolDef[]): Array<Record<string, unknown>> {
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }))
    }
  ]
}

/**
 * Gemini 流式对话
 * @param config 模型配置（endpoint 指向 v1beta 基址）
 * @param messages 对话消息
 * @param options 选项（中断信号、工具定义）
 */
export async function* chatGemini(
  config: ModelConfig,
  messages: Message[],
  options: ChatOptions
): AsyncGenerator<ChatDelta, void, unknown> {
  const base = config.apiUrl.replace(/\/$/, '')
  const url = `${base}/models/${config.modelId}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey ?? '')}`
  const { system, contents } = toGeminiContents(messages)
  const tools = options.tools?.length ? toGeminiTools(options.tools) : undefined

  const resp = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: { temperature: config.temperature, topP: config.topP },
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        ...(tools ? { tools } : {})
      })
    },
    { timeoutSec: config.timeout, retryCount: config.retryCount, signal: options.signal }
  )

  const body = await assertStreamOk(resp)
  const toolCalls: ToolCall[] = []

  for await (const data of parseSSE(body, options.signal)) {
    if (data === '[DONE]') break
    let chunk: GeminiStreamChunk
    try {
      chunk = JSON.parse(data) as GeminiStreamChunk
    } catch {
      continue
    }
    const parts = chunk.candidates?.[0]?.content?.parts ?? []
    for (const part of parts) {
      if (part.text) {
        yield { content: part.text }
      } else if (part.functionCall?.name) {
        toolCalls.push({
          id: `gemini-${toolCalls.length}`,
          name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args ?? {})
        })
      }
    }
  }

  if (toolCalls.length) yield { content: '', toolCalls }
}

