/**
 * OpenAI 兼容 provider
 *
 * 适配 OpenAI Chat Completions API 及其兼容端点（Ollama、LM Studio、deepseek 等）。
 * 用 SSE 流式读取逐 token 产出；支持 function calling：发送 tools 定义、
 * 转换 assistant.tool_calls 与 tool 结果消息、聚合流式 tool_calls。
 */
import type { Message, ModelConfig, ToolCall } from '../types'
import type { ChatDelta, ChatOptions, ToolDef } from './index'
import { parseSSE, assertStreamOk, fetchWithRetry, DEFAULT_MAX_TOKENS } from './sse'

/** OpenAI 流式 tool_call 分片 */
interface OpenAIToolCallChunk {
  index?: number
  id?: string
  function?: { name?: string; arguments?: string }
}

/** OpenAI 流式响应块的最小结构 */
interface OpenAIStreamChunk {
  choices?: Array<{
    delta?: { content?: string | null; tool_calls?: OpenAIToolCallChunk[] }
  }>
}

/** OpenAI 消息格式（含工具调用与工具结果） */
interface OpenAIMessage {
  role: string
  content: string | null
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
  tool_call_id?: string
}

/**
 * 把内部 Message 转为 OpenAI messages 格式（保留 tool 消息与 assistant 工具调用）
 * @param messages 内部消息列表
 */
function toOpenAIMessages(messages: Message[]): OpenAIMessage[] {
  return messages.map((m) => {
    if (m.role === 'tool') {
      return { role: 'tool', content: m.content, tool_call_id: m.toolCallId }
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((t) => ({
          id: t.id,
          type: 'function' as const,
          function: { name: t.name, arguments: t.arguments }
        }))
      }
    }
    return { role: m.role, content: m.content }
  })
}

/**
 * 把工具定义转为 OpenAI tools 格式
 * @param tools 工具定义
 */
function toOpenAITools(tools: ToolDef[]): Array<Record<string, unknown>> {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters }
  }))
}

/**
 * 累积器：把流式 tool_call 分片按 index 合并成完整 ToolCall
 */
class ToolCallAccumulator {
  private slots = new Map<number, ToolCall>()

  /** 合并一个分片 */
  push(chunk: OpenAIToolCallChunk): void {
    const idx = chunk.index ?? 0
    const cur = this.slots.get(idx) ?? { id: '', name: '', arguments: '' }
    if (chunk.id) cur.id = chunk.id
    if (chunk.function?.name) cur.name = chunk.function.name
    if (chunk.function?.arguments) cur.arguments += chunk.function.arguments
    this.slots.set(idx, cur)
  }

  /** 是否收到过工具调用分片 */
  get hasAny(): boolean {
    return this.slots.size > 0
  }

  /** 取出按 index 排序的完整工具调用 */
  toArray(): ToolCall[] {
    return [...this.slots.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
  }
}

/**
 * OpenAI 兼容流式对话
 * @param config 模型配置
 * @param messages 对话消息
 * @param options 选项（中断信号、工具定义）
 */
export async function* chatOpenAI(
  config: ModelConfig,
  messages: Message[],
  options: ChatOptions
): AsyncGenerator<ChatDelta, void, unknown> {
  const url = `${config.apiUrl.replace(/\/$/, '')}/chat/completions`
  const tools = options.tools?.length ? toOpenAITools(options.tools) : undefined

  const resp = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey ?? ''}`
      },
      body: JSON.stringify({
        model: config.modelId,
        messages: toOpenAIMessages(messages),
        temperature: config.temperature,
        top_p: config.topP,
        // 显式带上 max_tokens：兼容"OpenAI 格式→Claude 后端"代理（Claude 必填该字段，
        // 缺失会回 422）；对纯 OpenAI/Ollama/DeepSeek 是合法可选字段，带上无副作用。
        max_tokens: DEFAULT_MAX_TOKENS,
        stream: true,
        ...(tools ? { tools } : {})
      })
    },
    { timeoutSec: config.timeout, retryCount: config.retryCount, signal: options.signal }
  )

  const body = await assertStreamOk(resp)
  const acc = new ToolCallAccumulator()

  for await (const data of parseSSE(body, options.signal)) {
    if (data === '[DONE]') break
    let chunk: OpenAIStreamChunk
    try {
      chunk = JSON.parse(data) as OpenAIStreamChunk
    } catch {
      // 跳过无法解析的行（如心跳注释），不中断整体流
      continue
    }
    const delta = chunk.choices?.[0]?.delta
    if (delta?.tool_calls) for (const tc of delta.tool_calls) acc.push(tc)
    if (delta?.content) yield { content: delta.content }
  }

  // 流末：如有工具调用，整体产出一次
  if (acc.hasAny) yield { content: '', toolCalls: acc.toArray() }
}
