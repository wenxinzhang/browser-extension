/**
 * ID 生成工具
 */

/**
 * 生成唯一 ID（优先用 crypto.randomUUID，回退时间戳+随机）
 */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
