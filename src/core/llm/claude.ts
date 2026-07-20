/**
 * Anthropic Claude provider
 *
 * 适配 Claude Messages API。与 OpenAI 的差异：
 * - system 提示走独立字段，不放 messages
 * - 需 x-api-key 与 anthropic-version 头；浏览器直连需 dangerous-direct-browser-access 头
 * - 文本流为 content_block_delta.text_delta；工具调用为 tool_use 块 + input_json_delta
 * - 工具结果以 user 消息内的 tool_result 块回灌，多个结果需合并进同一 user 回合
 */
import type { Message, ModelConfig, ToolCall } from '../types'
import type { ChatDelta, ChatOptions, ToolDef } from './index'
import { parseSSE, assertStreamOk, fetchWithRetry, DEFAULT_MAX_TOKENS } from './sse'

/** Claude 流式事件的最小结构 */
interface ClaudeStreamEvent {
  type?: string
  index?: number
  content_block?: { type?: string; id?: string; name?: string }
  delta?: { type?: string; text?: string; partial_json?: string }
}

/** Claude content block（请求体用） */
type ClaudeBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string }

/** Claude 回合消息 */
interface ClaudeTurn {
  role: 'user' | 'assistant'
  content: string | ClaudeBlock[]
}

/**
 * 把 assistant 消息转为 Claude content blocks（文本 + tool_use）
 * @param m assistant 消息
 */
function assistantBlocks(m: Message): ClaudeBlock[] {
  const blocks: ClaudeBlock[] = []
  if (m.content) blocks.push({ type: 'text', text: m.content })
  for (const t of m.toolCalls ?? []) {
    let input: unknown = {}
    try {
      input = t.arguments ? JSON.parse(t.arguments) : {}
    } catch {
      input = {}
    }
    blocks.push({ type: 'tool_use', id: t.id, name: t.name, input })
  }
  return blocks
}

/**
 * 拆分出 system 文本与 Claude 回合；合并连续 tool 消息进同一 user 回合
 * @param messages 内部消息列表
 */
function splitMessages(messages: Message[]): { system: string; turns: ClaudeTurn[] } {
  const systemParts: string[] = []
  const turns: ClaudeTurn[] = []

  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content)
    } else if (m.role === 'tool') {
      const block: ClaudeBlock = { type: 'tool_result', tool_use_id: m.toolCallId ?? '', content: m.content }
      const last = turns[turns.length - 1]
      // 连续 tool 结果并入上一个 user 回合，符合 Claude 对 tool_result 的位置要求
      if (last && last.role === 'user' && Array.isArray(last.content)) {
        last.content.push(block)
      } else {
        turns.push({ role: 'user', content: [block] })
      }
    } else if (m.role === 'assistant') {
      turns.push({ role: 'assistant', content: m.toolCalls?.length ? assistantBlocks(m) : m.content })
    } else {
      turns.push({ role: 'user', content: m.content })
    }
  }

  return { system: systemParts.join('\n\n'), turns }
}

/** 把工具定义转为 Claude tools 格式 */
function toClaudeTools(tools: ToolDef[]): Array<Record<string, unknown>> {
  return tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
}

/**
 * 流式工具调用累积器：按 index 记录 tool_use 块并拼接 input_json 分片
 */
class ClaudeToolAccumulator {
  private slots = new Map<number, ToolCall & { raw: string }>()

  /** content_block_start：登记一个 tool_use 块 */
  start(index: number, id: string, name: string): void {
    this.slots.set(index, { id, name, arguments: '', raw: '' })
  }

  /** input_json_delta：拼接该块的参数 JSON 分片 */
  appendInput(index: number, partial: string): void {
    const cur = this.slots.get(index)
    if (cur) cur.raw += partial
  }

  get hasAny(): boolean {
    return this.slots.size > 0
  }

  /** 定稿：把拼接的 raw 作为 arguments 输出 */
  toArray(): ToolCall[] {
    return [...this.slots.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => ({ id: v.id, name: v.name, arguments: v.raw || '{}' }))
  }
}

/**
 * Claude 流式对话
 * @param config 模型配置
 * @param messages 对话消息
 * @param options 选项（中断信号、工具定义）
 */
export async function* chatClaude(
  config: ModelConfig,
  messages: Message[],
  options: ChatOptions
): AsyncGenerator<ChatDelta, void, unknown> {
  const url = `${config.apiUrl.replace(/\/$/, '')}/messages`
  const { system, turns } = splitMessages(messages)
  const tools = options.tools?.length ? toClaudeTools(options.tools) : undefined

  const resp = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey ?? '',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: config.modelId,
        max_tokens: DEFAULT_MAX_TOKENS,
        temperature: config.temperature,
        top_p: config.topP,
        ...(system ? { system } : {}),
        messages: turns,
        stream: true,
        ...(tools ? { tools } : {})
      })
    },
    { timeoutSec: config.timeout, retryCount: config.retryCount, signal: options.signal }
  )

  const body = await assertStreamOk(resp)
  const acc = new ClaudeToolAccumulator()

  for await (const data of parseSSE(body, options.signal)) {
    let event: ClaudeStreamEvent
    try {
      event = JSON.parse(data) as ClaudeStreamEvent
    } catch {
      continue
    }
    if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
      acc.start(event.index ?? 0, event.content_block.id ?? '', event.content_block.name ?? '')
    } else if (event.type === 'content_block_delta') {
      if (event.delta?.type === 'text_delta' && event.delta.text) {
        yield { content: event.delta.text }
      } else if (event.delta?.type === 'input_json_delta' && event.delta.partial_json) {
        acc.appendInput(event.index ?? 0, event.delta.partial_json)
      }
    }
  }

  if (acc.hasAny) yield { content: '', toolCalls: acc.toArray() }
}
