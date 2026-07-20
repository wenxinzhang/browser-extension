/**
 * 敏感信息脱敏工具（共享）
 *
 * 运行日志、技能日志、工具日志在「写入前」「展示时」「导出时」统一调用，避免密钥/令牌/隐私
 * 落库或外泄。原 skillService.maskSecrets 抽取至此并扩展；skillService 重新导出以保持兼容。
 *
 * 设计原则：
 * - 只做「遮盖」不做「解析」，正则宁可多遮不可漏遮（安全优先，误伤可接受）。
 * - 幂等：对已遮盖文本再次调用不会二次破坏。
 * - 不抛错：任何输入都安全返回字符串。
 */

/** 统一遮盖占位符 */
const MASK = '••••••'

/**
 * 脱敏一段文本：遮盖密钥、令牌、密码、Cookie、手机号、邮箱、身份证、银行卡等。
 * @param text 原始文本
 * @returns 脱敏后的文本
 */
export function maskSecrets(text: string): string {
  if (!text) return text
  return (
    text
      // JSON 风格带引号键："password":"x" / "token": "abc"（键与冒号间有引号，需单独匹配）
      .replace(
        /("(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|pwd|authorization|cookie|session[_-]?id)"\s*:\s*)"[^"]*"/gi,
        `$1"${MASK}"`
      )
      // key/token/secret/password 等 = 或 : 后的值（非 JSON 引号形式）
      .replace(
        /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|pwd|authorization|cookie|session[_-]?id)\s*[=:]\s*)("?)([^\s"'&]+)/gi,
        `$1$2${MASK}`
      )
      // 常见令牌前缀：OpenAI sk-、GitHub ghp_/gho_、Slack xox*
      .replace(/\b(sk-|ghp_|gho_|ghs_|xox[baprs]-)[A-Za-z0-9]{6,}/g, `$1${MASK}`)
      // Bearer 令牌
      .replace(/(Bearer\s+)[A-Za-z0-9._-]{6,}/gi, `$1${MASK}`)
      // AWS Access Key
      .replace(/\bAKIA[0-9A-Z]{12,}\b/g, MASK)
      // 私钥块
      .replace(/-----BEGIN[\s\S]*?PRIVATE KEY-----[\s\S]*?-----END[\s\S]*?PRIVATE KEY-----/g, MASK)
      // 邮箱：保留首字符与域名，中间遮盖
      .replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, `$1${MASK}$2`)
      // 身份证号（18 位：前 17 位数字 + 校验位 0-9/X），保留前 3 后 2。
      // 必须在手机号/银行卡之前处理，避免 18 位串被更短的数字正则抢先切割。
      .replace(/\b(\d{3})\d{13}(\d[\dxX])\b/g, `$1${MASK}$2`)
      // 中国大陆手机号（11 位 1 开头），保留前 3 后 2
      .replace(/\b(1[3-9]\d)\d{6}(\d{2})\b/g, `$1${MASK}$2`)
      // 银行卡号（13-19 位连续数字），保留后 4
      .replace(/\b\d{9,15}(\d{4})\b/g, `${MASK}$1`)
  )
}

/**
 * 脱敏一段可能含路径/参数的堆栈或命令：在 maskSecrets 基础上，遮盖类 Windows/Unix 绝对路径中的用户名段。
 * @param text 堆栈或命令文本
 */
export function maskStackAndPaths(text: string): string {
  if (!text) return text
  return maskSecrets(text)
    // Windows 用户目录：C:\Users\<name>\
    .replace(/([A-Za-z]:\\Users\\)[^\\/]+/gi, `$1${MASK}`)
    // Unix home：/home/<name>/ 或 /Users/<name>/
    .replace(/(\/(?:home|Users)\/)[^/]+/g, `$1${MASK}`)
}

/**
 * 递归脱敏一个 JSON 兼容对象的所有字符串值（用于原始日志/结构化元数据展示）。
 * 敏感 key（如 password/token）的值整体遮盖；其余字符串值走 maskSecrets。
 * @param value 任意 JSON 值
 */
export function redactDeep<T>(value: T): T {
  return redactInner(value) as T
}

/** 敏感字段名（整体遮盖其值） */
const SENSITIVE_KEYS =
  /^(password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|api[_-]?key|apikey|authorization|cookie|session|private[_-]?key)$/i

function redactInner(value: unknown, keyName?: string): unknown {
  if (typeof value === 'string') {
    if (keyName && SENSITIVE_KEYS.test(keyName)) return MASK
    return maskSecrets(value)
  }
  if (Array.isArray(value)) return value.map((v) => redactInner(v))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactInner(v, k)
    }
    return out
  }
  return value
}
