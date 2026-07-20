/**
 * 运行日志筛选 / 统计 / 分页纯函数
 *
 * 无副作用、不依赖 Vue/存储，输入 RunLog 数组 + 条件输出结果，便于单测与复用。
 * 与 skills/skillFilter.ts 同构。
 */
import type {
  RunLog,
  RunLogQuery,
  RunLogStats,
  RunLogCategoryCounts,
  LogCategory
} from '../../../core/types'

/** 某天 00:00 的时间戳 */
export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 是否为「错误」维度日志（error/fatal 级或失败/超时状态，跨分类聚合） */
export function isErrorLog(log: RunLog): boolean {
  return log.level === 'error' || log.level === 'fatal' || log.status === 'failed' || log.status === 'timeout'
}

/** 判断一条日志是否命中查询条件（不含分页/排序） */
export function matchLog(log: RunLog, q: Partial<RunLogQuery>): boolean {
  if (q.category) {
    // 「错误」为跨分类聚合维度：按 error 级/失败状态判定，而非 category 字段严格相等
    if (q.category === 'error') {
      if (!isErrorLog(log)) return false
    } else if (log.category !== q.category) {
      return false
    }
  }
  if (q.level && log.level !== q.level) return false
  if (q.status && log.status !== q.status) return false
  if (q.module && log.module !== q.module) return false
  if (q.agentId && log.agentId !== q.agentId) return false
  if (q.projectId && log.projectId !== q.projectId) return false
  if (q.startTime !== undefined && log.startedAt < q.startTime) return false
  if (q.endTime !== undefined && log.startedAt > q.endTime) return false
  if (q.keyword) {
    const kw = q.keyword.trim().toLowerCase()
    if (kw) {
      const hay = [log.summary, log.module, log.requestId, log.agentName, log.errorMessage]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!hay.includes(kw)) return false
    }
  }
  return true
}

/** 应用筛选（不分页），返回命中集合 */
export function filterLogs(logs: RunLog[], q: Partial<RunLogQuery>): RunLog[] {
  return logs.filter((l) => matchLog(l, q))
}

/** 按开始时间排序（默认倒序） */
export function sortLogs(logs: RunLog[], dir: 'asc' | 'desc' = 'desc'): RunLog[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...logs].sort((a, b) => (a.startedAt - b.startedAt) * sign)
}

/** 总页数（至少 1 页） */
export function computeTotalPages(itemCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(itemCount / pageSize))
}

/** 取当前页 */
export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}

/** 页码夹在合法范围 [1, totalPages] */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(totalPages, Math.max(1, page))
}

/** 计算各分类数量（作用于已按「非分类」条件筛选后的集合） */
export function computeCategoryCounts(logs: RunLog[]): RunLogCategoryCounts {
  const counts: RunLogCategoryCounts = {
    conversation: 0,
    model: 0,
    skill: 0,
    tool: 0,
    mcp: 0,
    memory: 0,
    security: 0,
    system: 0,
    error: 0
  }
  for (const l of logs) {
    counts[l.category]++
    // 「错误」为跨分类聚合维度：任何 error 级/失败日志都计入（含 category!=='error' 的失败项）
    if (l.category !== 'error' && isErrorLog(l)) counts.error++
  }
  return counts
}

/**
 * 计算顶部统计（今日维度 + 保留天数外部传入）
 * @param logs 全量日志（未分页、未按分类过滤）
 * @param retentionDays 保留天数（读配置）
 * @param now 当前时间戳（便于测试注入）
 */
export function computeStats(logs: RunLog[], retentionDays: number, now: number = Date.now()): RunLogStats {
  const dayStart = startOfDay(now)
  const today = logs.filter((l) => l.startedAt >= dayStart)
  const todayTotal = today.length
  const todayErrors = today.filter((l) => l.level === 'error' || l.level === 'fatal' || l.status === 'failed').length

  // 已完成（非执行中）且有耗时的用于平均响应
  const done = today.filter((l) => l.status !== 'running' && typeof l.duration === 'number')
  const avgDurationMs = done.length ? done.reduce((s, l) => s + (l.duration ?? 0), 0) / done.length : 0

  // 成功率：成功 / 已完成（成功 + 失败 + 超时 + 拒绝 + 取消）
  const finished = today.filter((l) => l.status !== 'running' && l.status !== 'pending_approval')
  const succeeded = finished.filter((l) => l.status === 'success').length
  const successRate = finished.length ? succeeded / finished.length : 0

  return { todayTotal, todayErrors, avgDurationMs, successRate, retentionDays }
}

/** 分类中文标签（展示统一取此） */
export const CATEGORY_LABEL: Record<LogCategory, string> = {
  conversation: '对话',
  model: '模型调用',
  skill: 'Skill 调用',
  tool: '工具执行',
  mcp: 'MCP Server',
  memory: '记忆命中',
  security: '安全策略',
  system: '系统事件',
  error: '错误'
}
