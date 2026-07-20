/**
 * 错误分类与友好提示
 *
 * 把底层抛出的原始错误（fetch 网络失败、HTTP 状态码、CORS/CSP 拦截、中断等）
 * 归类为面向用户的可读中文提示，避免"Failed to fetch"这类静默无意义信息。
 * 供对话、工具、MCP 等各处 catch 统一调用。
 */

/** 错误类别 */
export type ErrorKind =
  | 'aborted'
  | 'network'
  | 'auth'
  | 'rate-limit'
  | 'server'
  | 'not-found'
  | 'cors'
  | 'timeout'
  | 'unknown'

/** 分类结果 */
export interface ClassifiedError {
  kind: ErrorKind
  /** 面向用户的中文提示 */
  message: string
}

/** 从错误信息中提取 HTTP 状态码（形如"（401）"或"status 401"） */
function extractStatus(text: string): number | null {
  const m = text.match(/\b([45]\d{2})\b/)
  return m ? Number(m[1]) : null
}

/**
 * 按 HTTP 状态码归类
 * @param status 状态码
 * @param raw 原始信息（附在提示后便于排查）
 */
function classifyStatus(status: number, raw: string): ClassifiedError {
  if (status === 401 || status === 403) {
    return { kind: 'auth', message: `鉴权失败（${status}）：API Key 无效或无权限，请到设置检查密钥与模型配置。` }
  }
  if (status === 404) {
    // 保留接口返回的原始原因：404 既可能是 API 地址错，也可能是模型 ID 不存在，
    // 二者需靠响应体区分（如 "model not found"），笼统文案会掩盖真正原因。
    const detail = raw.replace(/^模型请求失败（\d+）：/, '').slice(0, 200).trim()
    return {
      kind: 'not-found',
      message: detail
        ? `接口不存在（404）：${detail}。请检查模型的 API 地址（endpoint）与模型 ID 是否正确。`
        : `接口不存在（404）：请检查模型的 API 地址（endpoint）与模型 ID 是否正确。`
    }
  }
  if (status === 429) {
    return { kind: 'rate-limit', message: `请求过于频繁或额度不足（429）：请稍后重试或检查账户额度。` }
  }
  if (status >= 500) {
    return { kind: 'server', message: `模型服务异常（${status}）：服务端错误，请稍后重试。` }
  }
  return { kind: 'unknown', message: `请求失败（${status}）：${raw.slice(0, 200)}` }
}

/**
 * 把任意错误分类为友好提示
 *
 * @param error 捕获到的错误
 * @param context 可选场景前缀（如"读取网页""调用工具"），用于更贴切的提示
 * @returns 分类结果
 */
export function classifyError(error: unknown, context?: string): ClassifiedError {
  const err = error as { name?: string; message?: string }
  const name = err?.name ?? ''
  const raw = err?.message ?? String(error)
  const prefix = context ? `${context}：` : ''

  // 主动中断
  if (name === 'AbortError' || /abort/i.test(raw)) {
    return { kind: 'aborted', message: '已停止。' }
  }

  // 超时
  if (name === 'TimeoutError' || /timeout|timed out/i.test(raw)) {
    return { kind: 'timeout', message: `${prefix}请求超时，请检查网络或稍后重试。` }
  }

  // HTTP 状态码（provider 已把状态码拼进 message）
  const status = extractStatus(raw)
  if (status) return classifyStatus(status, raw)

  // fetch 网络层失败：TypeError: Failed to fetch —— 可能是断网、DNS、CORS、混合内容
  if (name === 'TypeError' && /fetch|network|load failed/i.test(raw)) {
    return {
      kind: 'network',
      message: `${prefix}网络请求失败：无法连接到服务。可能是断网、地址错误、跨域（CORS）被拦截或站点内容安全策略（CSP）限制。请检查 endpoint 与网络。`
    }
  }

  // 权限类（host 权限被拒）
  if (/权限|permission|denied/i.test(raw)) {
    return { kind: 'auth', message: `${prefix}${raw.slice(0, 200)}` }
  }

  return { kind: 'unknown', message: `${prefix}${raw.slice(0, 200) || '发生未知错误。'}` }
}

/**
 * 便捷方法：直接返回友好提示文本
 * @param error 捕获到的错误
 * @param context 场景前缀
 */
export function toFriendlyMessage(error: unknown, context?: string): string {
  return classifyError(error, context).message
}
