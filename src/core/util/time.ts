/**
 * 时间格式化工具
 *
 * 供技能列表/详情展示「最近运行」等相对时间，以及绝对时间戳格式化。
 */

/**
 * 把时间格式化为相对当前的中文描述（如 "12分钟前"、"3小时前"、"2天前"）
 * @param input 毫秒时间戳、ISO 字符串或 Date；空值返回占位
 */
export function formatRelative(input: number | string | Date | undefined | null): string {
  if (input === undefined || input === null || input === '') return '从未运行'
  const ts = typeof input === 'number' ? input : new Date(input).getTime()
  if (Number.isNaN(ts)) return '—'

  const diff = Date.now() - ts
  if (diff < 0) return '刚刚'

  const sec = Math.floor(diff / 1000)
  if (sec < 60) return '刚刚'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}分钟前`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour}小时前`
  const day = Math.floor(hour / 24)
  if (day < 30) return `${day}天前`
  const month = Math.floor(day / 30)
  if (month < 12) return `${month}个月前`
  return `${Math.floor(month / 12)}年前`
}

/**
 * 把时间格式化为 "YYYY-MM-DD HH:mm"（本地时区）
 * @param input 毫秒时间戳、ISO 字符串或 Date；空值返回占位
 */
export function formatDateTime(input: number | string | Date | undefined | null): string {
  if (input === undefined || input === null || input === '') return '—'
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
