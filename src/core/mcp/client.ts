/**
 * MCP 客户端 —— JSON-RPC 2.0 over Streamable HTTP
 *
 * 仅支持远程 HTTP/SSE MCP server（不支持本地 stdio）。协议流程：
 *   initialize → notifications/initialized → tools/list → tools/call
 * 服务端响应可能是 application/json 或 text/event-stream（SSE），两者都解析。
 * 扩展页可绕过 CORS，但需目标域 host 权限（由 useMcp 动态申请）。
 */
import type { McpServerConfig } from '../types'
import { parseSSE } from '../llm/sse'

/** MCP 协议版本 */
const PROTOCOL_VERSION = '2025-06-18'

/** 单次请求超时（毫秒） */
const REQUEST_TIMEOUT = 20000

/** 远程工具定义（tools/list 返回项） */
export interface McpToolInfo {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

/** tools/call 返回的内容块 */
interface McpContentBlock {
  type: string
  text?: string
}

/** JSON-RPC 响应 */
interface JsonRpcResponse {
  jsonrpc: '2.0'
  id?: number | string
  result?: unknown
  error?: { code: number; message: string }
}

/**
 * 从 fetch 响应中取出 JSON-RPC 结果（兼容 JSON 与 SSE 两种响应体）
 * @param resp fetch 响应
 * @param signal 中断信号
 */
async function readRpcResult(resp: Response, signal?: AbortSignal): Promise<unknown> {
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`MCP 请求失败（${resp.status}）：${detail.slice(0, 200) || resp.statusText}`)
  }
  const contentType = resp.headers.get('content-type') ?? ''

  // SSE：取首个含 result/error 的 JSON-RPC 消息
  if (contentType.includes('text/event-stream') && resp.body) {
    for await (const data of parseSSE(resp.body, signal)) {
      if (data === '[DONE]') break
      try {
        const msg = JSON.parse(data) as JsonRpcResponse
        if (msg.error) throw new Error(`MCP 错误：${msg.error.message}`)
        if (msg.result !== undefined) return msg.result
      } catch (e) {
        if (e instanceof Error && e.message.startsWith('MCP 错误')) throw e
        // 非 JSON-RPC 行（心跳等）跳过
      }
    }
    throw new Error('MCP SSE 响应未包含有效结果')
  }

  // 普通 JSON
  const text = await resp.text()
  if (!text.trim()) return undefined
  const msg = JSON.parse(text) as JsonRpcResponse
  if (msg.error) throw new Error(`MCP 错误：${msg.error.message}`)
  return msg.result
}

/**
 * MCP 客户端：维护与单个 server 的会话，提供工具列举与调用
 */
export class McpClient {
  private nextId = 1
  private sessionId: string | null = null

  constructor(private readonly config: McpServerConfig) {}

  /** 组装请求头（含用户自定义头与会话头） */
  private headers(): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...this.config.headers
    }
    if (this.sessionId) h['Mcp-Session-Id'] = this.sessionId
    return h
  }

  /**
   * 发一个 JSON-RPC 请求并返回 result；带超时与中断
   * @param method 方法名
   * @param params 参数
   * @param signal 外部中断信号
   */
  private async rpc(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT)
    // 原生合并多个信号，任一触发即中断，且自动清理监听（Chrome 116+）
    const merged = signal ? AbortSignal.any([timeout, signal]) : timeout
    const resp = await fetch(this.config.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
      signal: merged
    })
    // 首个响应可能通过头返回会话 ID，后续请求需带上
    const sid = resp.headers.get('mcp-session-id')
    if (sid) this.sessionId = sid
    return await readRpcResult(resp, merged)
  }

  /** 发一个 JSON-RPC 通知（无 id，不等结果） */
  private async notify(method: string): Promise<void> {
    await fetch(this.config.url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', method })
    }).catch(() => undefined)
  }

  /**
   * 握手：initialize + initialized 通知
   * @param signal 中断信号
   */
  async initialize(signal?: AbortSignal): Promise<void> {
    await this.rpc(
      'initialize',
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'AG-UI-Agent', version: '1.0.0' }
      },
      signal
    )
    await this.notify('notifications/initialized')
  }

  /**
   * 列举远程工具
   * @param signal 中断信号
   */
  async listTools(signal?: AbortSignal): Promise<McpToolInfo[]> {
    const result = (await this.rpc('tools/list', {}, signal)) as { tools?: McpToolInfo[] }
    return result?.tools ?? []
  }

  /**
   * 调用一个远程工具，返回拼接后的文本结果
   * @param name 工具名（远程原始名，不含命名空间前缀）
   * @param args 调用参数
   * @param signal 中断信号
   */
  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const result = (await this.rpc('tools/call', { name, arguments: args }, signal)) as {
      content?: McpContentBlock[]
      isError?: boolean
    }
    const text = (result?.content ?? [])
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('\n')
    if (result?.isError) throw new Error(text || '工具返回错误')
    return text || '(工具无文本输出)'
  }
}
