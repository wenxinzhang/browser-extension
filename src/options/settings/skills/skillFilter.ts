/**
 * Skills 筛选 / 统计 / 分页纯函数
 *
 * 从 useSkillsAdmin 抽出的无副作用逻辑，便于单测与复用。
 * 不依赖 Vue 响应式或存储，输入技能数组 + 条件，输出结果。
 */
import type {
  SkillConfig,
  SkillCategory,
  SkillStatus,
  SkillRiskLevel,
  SkillSource
} from '../../../core/types'

/** 分类筛选值（含“全部”） */
export type CategoryFilter = SkillCategory | 'all'
/** 能力类型筛选值 */
export type TypeFilter = SkillConfig['capabilities'][number]['type'] | 'all'
/** 风险筛选值（'high' 表示 L3 及以上的高风险聚合） */
export type RiskFilter = SkillRiskLevel | 'all' | 'high'
/** 状态筛选值 */
export type StatusFilter = SkillStatus | 'all'
/** 来源筛选值（含“全部”） */
export type SourceFilter = SkillSource | 'all'

/** 高风险等级集合（L3+） */
export const HIGH_RISK_LEVELS: readonly SkillRiskLevel[] = ['L3', 'L4', 'L5']

/** 判断是否高风险 */
export function isHighRisk(level: SkillRiskLevel): boolean {
  return HIGH_RISK_LEVELS.includes(level)
}

/**
 * 语义化版本比较：a 是否比 b 新（严格大于）。
 * 容忍前缀 'v'、缺省段（'1.2' 视作 '1.2.0'）；非数字段按 0 处理。
 * 供「待更新」判定：remoteVersion 比当前 version 新时计入。
 * @returns a > b 返回 true，否则 false
 */
export function isVersionNewer(a: string, b: string): boolean {
  const parse = (v: string): number[] =>
    v.replace(/^v/i, '').split('.').map((n) => {
      const x = parseInt(n, 10)
      return Number.isFinite(x) ? x : 0
    })
  const pa = parse(a)
  const pb = parse(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da > db
  }
  return false
}

/**
 * 判断技能是否「待更新」：来自 HUB 且远程版本比当前版本新。
 * @param s 技能配置
 */
export function isPendingUpdate(s: SkillConfig): boolean {
  if (s.source !== 'hub' || !s.remoteVersion) return false
  return isVersionNewer(s.remoteVersion, s.version)
}

/** 组合筛选条件 */
export interface FilterCriteria {
  category: CategoryFilter
  search: string
  type: TypeFilter
  risk: RiskFilter
  status: StatusFilter
  agent: string
  /**
   * 来源筛选（可选，默认 'all' 不过滤）。
   * 设为可选是为了兼容既有调用与单测的 FilterCriteria 字面量（无 source 字段），
   * 新增此字段不破坏既有 6 字段调用点。
   */
  source?: SourceFilter
}

/** 顶部统计卡片数值 */
export interface OverviewStats {
  total: number
  enabled: number
  highRisk: number
  invocations7d: number
  failureRate: number
  /** 待更新：source==='hub' 且远程版本比当前版本新的技能数 */
  pending: number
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
    // 来源筛选：内置技能视为 'builtin'；imported 与 installed 同属「自定义」，
    // 归一到 'installed' 以对齐 SOURCE_META 徽章语义（否则 ZIP 导入的 imported 技能
    // 徽章显示「自定义」却无法被「自定义」筛选项筛出）。
    if (c.source && c.source !== 'all') {
      const raw: SkillSource = s.builtin ? 'builtin' : s.source ?? 'installed'
      const src: SkillSource = raw === 'imported' ? 'installed' : raw
      if (src !== c.source) return false
    }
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
  const pending = skills.filter(isPendingUpdate).length
  return { total, enabled, highRisk, invocations7d, failureRate, pending }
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

// ============ 来源页签分区 ============

// 页签标识以 skillTabs.ts 为单一来源（skillTabs 是纯类型/常量模块，无反向依赖，导入无环）。
// 本地 TabKey 设为其别名并导出，既保持既有 import { TabKey } 不变，又避免两处定义漂移。
import type { SkillTabKey } from './skillTabs'
export type TabKey = SkillTabKey

/**
 * 判断技能属于哪个来源页签。
 * - builtin：内置只读技能（builtin=true）
 * - installed：用户本地技能（source installed/imported/hub，或缺省视为 installed）
 * market/imports 目前无本地数据（远程市场与导入记录后续接入），归类时不落入任何本地页签。
 */
function skillBelongsToTab(s: SkillConfig, tab: TabKey): boolean {
  if (s.builtin) return tab === 'builtin'
  // 非内置：一律归「已安装」（含 installed/imported/hub 已落地的）
  if (tab === 'installed') return true
  // market/imports 是远程/记录类页签，本地技能不落入
  return false
}

/**
 * 按来源页签分区（在其它筛选之前应用，作为顶层分区）
 * @param skills 全部技能
 * @param tab 当前页签
 */
export function filterByTab(skills: SkillConfig[], tab: TabKey): SkillConfig[] {
  return skills.filter((s) => skillBelongsToTab(s, tab))
}

/**
 * 计算各页签数量（供页签徽标）。market/imports 暂无本地数据恒为 0。
 * @param skills 全部技能
 */
export function computeTabCounts(skills: SkillConfig[]): Record<TabKey, number> {
  const counts: Record<TabKey, number> = { installed: 0, builtin: 0, market: 0, imports: 0 }
  for (const s of skills) {
    if (s.builtin) counts.builtin++
    else counts.installed++
  }
  return counts
}
