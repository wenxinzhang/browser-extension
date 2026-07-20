/**
 * 工具筛选 / 统计 / 分页纯函数
 *
 * 从 useToolsAdmin 抽出的无副作用逻辑，便于单测与复用。
 * 不依赖 Vue 响应式或存储，输入工具数组 + 条件，输出结果。
 */
import type { ToolConfig, ToolCategory, ToolStatus, ToolRiskLevel } from '../../../core/types'

/** 分类筛选值（含“全部”） */
export type CategoryFilter = ToolCategory | 'all'
/** 类型筛选值（按分类筛，与设计图“类型”下拉一致） */
export type TypeFilter = ToolCategory | 'all'
/** 风险筛选值（'high' 表示 L3 及以上的高风险聚合） */
export type RiskFilter = ToolRiskLevel | 'all' | 'high'
/** 状态筛选值 */
export type StatusFilter = ToolStatus | 'all'

/** 高风险等级集合（L3+） */
export const HIGH_RISK_LEVELS: readonly ToolRiskLevel[] = ['L3', 'L4', 'L5']

/** 判断是否高风险 */
export function isHighRisk(level: ToolRiskLevel): boolean {
  return HIGH_RISK_LEVELS.includes(level)
}

/** 组合筛选条件 */
export interface FilterCriteria {
  category: CategoryFilter
  search: string
  type: TypeFilter
  risk: RiskFilter
  status: StatusFilter
}

/** 顶部统计卡片数值 */
export interface OverviewStats {
  total: number
  enabled: number
  highRisk: number
  invocationsToday: number
}

/**
 * 应用组合筛选，返回命中工具（保持原顺序）
 * @param tools 全部工具
 * @param c 筛选条件
 */
export function filterTools(tools: ToolConfig[], c: FilterCriteria): ToolConfig[] {
  const q = c.search.trim().toLowerCase()
  return tools.filter((t) => {
    if (c.category !== 'all' && t.category !== c.category) return false
    if (c.type !== 'all' && t.category !== c.type) return false
    if (c.risk === 'high') {
      if (!isHighRisk(t.riskLevel)) return false
    } else if (c.risk !== 'all' && t.riskLevel !== c.risk) {
      return false
    }
    if (c.status !== 'all' && t.status !== c.status) return false
    if (q) {
      const hay = [t.name, t.code, t.description].join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

/**
 * 计算各分类数量（含“全部”）
 * @param tools 全部工具
 */
export function computeCategoryCounts(tools: ToolConfig[]): Record<CategoryFilter, number> {
  const counts: Record<CategoryFilter, number> = {
    all: tools.length,
    cli: 0,
    api: 0,
    database: 0,
    file: 0,
    page: 0,
    browser: 0,
    external: 0
  }
  for (const t of tools) counts[t.category]++
  return counts
}

/**
 * 计算顶部统计（今日调用取各工具 invocationCountToday 之和）
 * @param tools 全部工具
 */
export function computeOverview(tools: ToolConfig[]): OverviewStats {
  const total = tools.length
  const enabled = tools.filter((t) => t.enabled).length
  const highRisk = tools.filter((t) => isHighRisk(t.riskLevel)).length
  const invocationsToday = tools.reduce((sum, t) => sum + (t.invocationCountToday ?? 0), 0)
  return { total, enabled, highRisk, invocationsToday }
}

/** 总页数（至少 1 页） */
export function computeTotalPages(itemCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(itemCount / pageSize))
}

/**
 * 取当前页数据
 * @param items 全部（已筛选）数据
 * @param page 当前页（从 1 起）
 * @param pageSize 每页条数
 */
export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}

/**
 * 把目标页码夹在合法范围 [1, totalPages]
 * @param page 目标页
 * @param totalPages 总页数
 */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(totalPages, Math.max(1, page))
}
