/**
 * SSE（Server-Sent Events）流解析
 *
 * 把 fetch 响应体的 ReadableStream 解析成一行行 data 负载。
 * 用于 OpenAI / Claude 等流式接口的逐 token 读取。
 */

/**
 * 默认最大输出 token 数。
 *
 * Claude Messages API 强制要求 max_tokens；经 OpenAI 兼容代理（如把 OpenAI 格式转发到
 * Claude 后端的网关）转发时，若请求体缺该字段，上游会回 422（表现为代理包装的
 * bad_response_status_code）。故 OpenAI 与 Claude 两个 provider 统一带上此默认值。
 * 对纯 OpenAI / Ollama / DeepSeek 而言 max_tokens 是合法可选字段，带上通用安全。
 */
export const DEFAULT_MAX_TOKENS = 4096

/** 请求可靠性选项：超时与重试，取自 ModelConfig.timeout / retryCount */
export interface RequestReliability {
  /** 单次请求超时（秒）；<=0 或缺省表示不超时 */
  timeoutSec?: number
  /** 建立连接失败/超时/5xx 时的自动重试次数 */
  retryCount?: number
  /** 调用方中断信号（用户手动停止） */
  signal?: AbortSignal
}

/**
 * 合并多个 AbortSignal 为一个（任一触发即中断）
 *
 * 不用 AbortSignal.any 以兼容更老的运行时；用一次性监听转发 abort 原因。
 * @param signals 待合并的信号列表
 */
function combineSignals(signals: AbortSignal[]): AbortSignal {
  const ctrl = new AbortController()
  for (const s of signals) {
    if (s.aborted) {
      ctrl.abort(s.reason)
      break
    }
    s.addEventListener('abort', () => ctrl.abort(s.reason), { once: true })
  }
  return ctrl.signal
}

/**
 * 为一次请求构造「用户信号 + 超时信号」的组合信号
 * @param signal 用户中断信号
 * @param timeoutSec 超时秒数（<=0 或缺省则不加超时）
 * @returns 组合信号与清理函数（请求返回后调用以清除定时器）
 */
function buildSignal(
  signal: AbortSignal | undefined,
  timeoutSec: number | undefined
): { signal: AbortSignal | undefined; clear: () => void } {
  const parts: AbortSignal[] = []
  if (signal) parts.push(signal)
  let timer: ReturnType<typeof setTimeout> | undefined
  if (timeoutSec && timeoutSec > 0) {
    const ctrl = new AbortController()
    timer = setTimeout(() => ctrl.abort(new DOMException('模型请求超时', 'TimeoutError')), timeoutSec * 1000)
    parts.push(ctrl.signal)
  }
  const clear = (): void => {
    if (timer) clearTimeout(timer)
  }
  if (parts.length === 0) return { signal: undefined, clear }
  if (parts.length === 1) return { signal: parts[0], clear }
  return { signal: combineSignals(parts), clear }
}

/**
 * 带超时与重试的 fetch（用于流式模型请求的建连阶段）
 *
 * 仅对「建立连接」做超时与重试：网络错误、超时、5xx 会重试；
 * 用户主动中断不重试；4xx 直接返回交由上层解析错误详情。
 * 一旦开始读流即不再重试（避免重复输出）。
 * @param url 请求地址
 * @param init fetch 选项（不含 signal，由本函数注入组合信号）
 * @param rel 可靠性选项（超时/重试/用户信号）
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  rel: RequestReliability
): Promise<Response> {
  const retries = Math.max(0, rel.retryCount ?? 0)
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (rel.signal?.aborted) throw new DOMException('已中断', 'AbortError')
    const { signal, clear } = buildSignal(rel.signal, rel.timeoutSec)
    try {
      const resp = await fetch(url, { ...init, signal })
      clear()
      // 5xx 视为可重试的服务端故障；仍有重试额度则重来
      if (resp.status >= 500 && attempt < retries) {
        // 显式取消被丢弃响应的流，尽快释放底层连接，避免重试期间连接槽位被半开占用
        resp.body?.cancel().catch(() => undefined)
        lastErr = new Error(`模型服务错误（${resp.status}）`)
        continue
      }
      return resp
    } catch (e) {
      clear()
      // 用户主动中断：不重试，直接抛出
      if (rel.signal?.aborted) throw e
      lastErr = e
      if (attempt >= retries) throw e
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('模型请求失败')
}

/**
 * 校验流式响应可用，否则抛出带状态码与详情的错误
 *
 * OpenAI 与 Claude provider 共用的响应前置检查。
 * @param resp fetch 响应
 * @returns 非空的响应体流
 */
export async function assertStreamOk(resp: Response): Promise<ReadableStream<Uint8Array>> {
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`模型请求失败（${resp.status}）：${detail.slice(0, 300) || resp.statusText}`)
  }
  if (!resp.body) {
    throw new Error('模型响应无数据流')
  }
  return resp.body
}

/**
 * 逐条产出 SSE 的 data 字段文本（不含 "data: " 前缀）
 *
 * 遵循 SSE 规范按空行分隔事件，聚合多行 data。调用方自行解析 JSON 或识别 [DONE]。
 * @param body fetch 响应体流
 * @param signal 中断信号，触发后停止读取
 */
export async function* parseSSE(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncGenerator<string, void, unknown> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      if (signal?.aborted) break

      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      // 按事件分隔（空行）切分，保留最后一段不完整的留待下轮
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() ?? ''

      for (const event of events) {
        const data = extractData(event)
        if (data !== null) yield data
      }
    }

    // 处理流结束时缓冲区残留的最后一个事件
    const tail = extractData(buffer)
    if (tail !== null) yield tail
  } finally {
    // 主动释放读取锁，配合中断尽快结束
    reader.cancel().catch(() => undefined)
  }
}

/**
 * 从单个 SSE 事件块中提取并拼接 data 字段
 * @param event 事件文本块（可能含多行）
 * @returns data 内容；无 data 行时返回 null
 */
function extractData(event: string): string | null {
  const lines = event.split(/\r?\n/)
  const dataLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('data:')) {
      // 去掉 "data:" 前缀及其后单个空格
      dataLines.push(line.slice(5).replace(/^ /, ''))
    }
  }

  return dataLines.length > 0 ? dataLines.join('\n') : null
}
