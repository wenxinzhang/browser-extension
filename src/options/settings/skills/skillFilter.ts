/**
 * Skills 筛选 / 统计 / 分页纯函数
 *
 * 从 useSkillsAdmin 抽出的无副作用逻辑，便于单测与复用。
 * 不依赖 Vue 响应式或存储，输入技能数组 + 条件，输出结果。
 */
import type { SkillConfig, SkillCategory, SkillStatus, SkillRiskLevel } from '../../../core/types'

/** 分类筛选值（含“全部”） */
export type CategoryFilter = SkillCategory | 'all'
/** 能力类型筛选值 */
export type TypeFilter = SkillConfig['capabilities'][number]['type'] | 'all'
/** 风险筛选值（'high' 表示 L3 及以上的高风险聚合） */
export type RiskFilter = SkillRiskLevel | 'all' | 'high'
/** 状态筛选值 */
export type StatusFilter = SkillStatus | 'all'

/** 高风险等级集合（L3+） */
export const HIGH_RISK_LEVELS: readonly SkillRiskLevel[] = ['L3', 'L4', 'L5']

/** 判断是否高风险 */
export function isHighRisk(level: SkillRiskLevel): boolean {
  return HIGH_RISK_LEVELS.includes(level)
}

/** 组合筛选条件 */
export interface FilterCriteria {
  category: CategoryFilter
  search: string
  type: TypeFilter
  risk: RiskFilter
  status: StatusFilter
  agent: string
}

/** 顶部统计卡片数值 */
export interface OverviewStats {
  total: number
  enabled: number
  highRisk: number
  invocations7d: number
  failureRate: number
}

/**
 * 应用组合筛选，返回命中技能（保持原顺序）
 * @param skills 全部技能
 * @param c 筛选条件
 */
export function filterSkills(skills: SkillConfig[], c: FilterCriteria): SkillConfig[] {
  const q = c.search.trim().toLowerCase()
  return skills.filter((s) => {
    if (c.category !== 'all' && s.category !== c.category) return false
    if (c.type !== 'all' && !s.capabilities.some((cap) => cap.type === c.type)) return false
    if (c.risk === 'high') {
      if (!isHighRisk(s.riskLevel)) return false
    } else if (c.risk !== 'all' && s.riskLevel !== c.risk) {
      return false
    }
    if (c.status !== 'all' && s.status !== c.status) return false
    if (c.agent !== 'all' && !s.applicableAgentIds.includes(c.agent)) return false
    if (q) {
      const hay = [s.name, s.code, s.description, ...s.triggerRules.keywords].join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

/**
 * 计算各分类数量（含“全部”）
 * @param skills 全部技能
 */
export function computeCategoryCounts(skills: SkillConfig[]): Record<CategoryFilter, number> {
  const counts: Record<CategoryFilter, number> = {
    all: skills.length,
    query: 0,
    generation: 0,
    operation: 0,
    cli: 0,
    decision: 0,
    workflow: 0
  }
  for (const s of skills) counts[s.category]++
  return counts
}

/**
 * 计算顶部统计
 * @param skills 全部技能
 */
export function computeOverview(skills: SkillConfig[]): OverviewStats {
  const total = skills.length
  const enabled = skills.filter((s) => s.enabled).length
  const highRisk = skills.filter((s) => isHighRisk(s.riskLevel)).length
  const invocations7d = skills.reduce((sum, s) => sum + s.invocationCount7d, 0)
  const failures7d = skills.reduce((sum, s) => sum + s.failureCount7d, 0)
  const failureRate = invocations7d > 0 ? failures7d / invocations7d : 0
  return { total, enabled, highRisk, invocations7d, failureRate }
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
