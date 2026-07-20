/**
 * 安全策略筛选 / 搜索 / 分页 / 统计 / 冲突检测（纯函数，便于单测）
 *
 * 不依赖 DB / Vue，输入策略数组与筛选条件，输出派生结果。
 */
import type {
  SecurityPolicyRule,
  SecurityPolicyCategory,
  SecurityPolicyStatus
} from '../../../core/types'

/** 列表筛选条件 */
export interface PolicyQuery {
  category: SecurityPolicyCategory
  status: SecurityPolicyStatus | 'all'
  keyword: string
}

/** 统计卡数据 */
export interface PolicyStats {
  /** 启用策略数 */
  enabledCount: number
  /** 今日拦截次数（由外部传入命中数，纯函数不读库） */
  blockedToday: number
  /** 安全评分（0–100） */
  securityScore: number
  /** 已保护资源数（scope 去重） */
  protectedResourceCount: number
}

/** 单条策略是否匹配关键词（名称/说明/类型/适用范围文本） */
export function matchKeyword(policy: SecurityPolicyRule, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase()
  if (!kw) return true
  const scopeText = [
    ...policy.scope.roleIds,
    ...policy.scope.departmentIds,
    ...policy.scope.toolIds,
    ...policy.scope.skillIds,
    ...policy.scope.domains,
    ...policy.scope.directories
  ].join(' ')
  return [policy.name, policy.description, policy.type, scopeText]
    .join(' ')
    .toLowerCase()
    .includes(kw)
}

/** 按 分类 + 状态 + 关键词 过滤 */
export function filterPolicies(policies: SecurityPolicyRule[], query: PolicyQuery): SecurityPolicyRule[] {
  return policies.filter((p) => {
    if (p.category !== query.category) return false
    if (query.status !== 'all' && p.status !== query.status) return false
    if (!matchKeyword(p, query.keyword)) return false
    return true
  })
}

/** 各分类的策略计数 */
export function computeCategoryCounts(
  policies: SecurityPolicyRule[]
): Record<SecurityPolicyCategory, number> {
  const counts: Record<SecurityPolicyCategory, number> = {
    access_control: 0,
    data_protection: 0,
    content_security: 0,
    session_security: 0,
    behavior_audit: 0
  }
  for (const p of policies) counts[p.category]++
  return counts
}

/** 分页：计算总页数（至少 1 页） */
export function computeTotalPages(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize))
}

/** 分页：把页码钳制到 [1, totalPages] */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, page), totalPages)
}

/** 分页：取某页数据 */
export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}

/** 已保护资源数：所有启用策略 scope 内去重的（工具/Skill/MCP/智能体/域名/目录/数据源/API） */
export function computeProtectedResourceCount(policies: SecurityPolicyRule[]): number {
  const set = new Set<string>()
  for (const p of policies) {
    if (!p.enabled) continue
    const s = p.scope
    for (const arr of [
      s.toolIds,
      s.skillIds,
      s.mcpServerIds,
      s.agentIds,
      s.domains,
      s.directories,
      s.dataSourceIds,
      s.apiIds
    ]) {
      for (const v of arr) if (v) set.add(`${arrKey(arr, s)}:${v}`)
    }
  }
  return set.size
}

/** 为 Set 去重生成资源命名空间前缀，避免不同域的同名值互相抵消 */
function arrKey(arr: string[], s: SecurityPolicyRule['scope']): string {
  if (arr === s.toolIds) return 'tool'
  if (arr === s.skillIds) return 'skill'
  if (arr === s.mcpServerIds) return 'mcp'
  if (arr === s.agentIds) return 'agent'
  if (arr === s.domains) return 'domain'
  if (arr === s.directories) return 'dir'
  if (arr === s.dataSourceIds) return 'ds'
  return 'api'
}

/**
 * 安全评分（0–100）：加权四项。
 * - 启用覆盖率 40%：启用策略 / 总策略
 * - 高风险覆盖 25%：有拒绝/审批动作的启用策略占比
 * - 拦截健康度 20%：有拦截记录视为防护在生效（blockedToday>0 满分，否则 60 分基线）
 * - 配置完整度 15%：启用策略中 scope 非空 + 有说明的占比
 * 无策略时返回 0。
 */
export function computeSecurityScore(policies: SecurityPolicyRule[], blockedToday: number): number {
  if (policies.length === 0) return 0
  const enabled = policies.filter((p) => p.enabled)
  const enabledRate = enabled.length / policies.length
  const strongRate =
    enabled.length === 0
      ? 0
      : enabled.filter((p) => p.action === 'deny' || p.action === 'approve').length / enabled.length
  const interceptHealth = blockedToday > 0 ? 1 : 0.6
  const completeRate =
    enabled.length === 0
      ? 0
      : enabled.filter((p) => scopeNonEmpty(p) && p.description.trim().length > 0).length / enabled.length
  const score = enabledRate * 40 + strongRate * 25 + interceptHealth * 20 + completeRate * 15
  return Math.round(score)
}

/** scope 是否含任一资源 */
function scopeNonEmpty(p: SecurityPolicyRule): boolean {
  const s = p.scope
  return (
    s.toolIds.length +
      s.skillIds.length +
      s.mcpServerIds.length +
      s.agentIds.length +
      s.roleIds.length +
      s.departmentIds.length +
      s.domains.length +
      s.directories.length >
    0
  )
}

/** 计算完整统计（blockedToday 由调用方从命中日志传入） */
export function computeStats(policies: SecurityPolicyRule[], blockedToday: number): PolicyStats {
  return {
    enabledCount: policies.filter((p) => p.status === 'enabled').length,
    blockedToday,
    securityScore: computeSecurityScore(policies, blockedToday),
    protectedResourceCount: computeProtectedResourceCount(policies)
  }
}

/** 一条冲突描述 */
export interface PolicyConflict {
  type: 'duplicate_priority' | 'allow_deny' | 'scope_overlap'
  message: string
  /** 冲突涉及的其它策略 id */
  conflictWith: string[]
}

/** 两条策略的 scope 是否在关键真实域（工具/Skill/MCP/域名/目录）上有交集 */
function scopeOverlaps(a: SecurityPolicyRule, b: SecurityPolicyRule): boolean {
  const pick = (p: SecurityPolicyRule): string[] => [
    ...p.scope.toolIds.map((v) => `tool:${v}`),
    ...p.scope.skillIds.map((v) => `skill:${v}`),
    ...p.scope.mcpServerIds.map((v) => `mcp:${v}`),
    ...p.scope.domains.map((v) => `domain:${v}`),
    ...p.scope.directories.map((v) => `dir:${v}`)
  ]
  const setA = new Set(pick(a))
  return pick(b).some((v) => setA.has(v))
}

/**
 * 检测候选策略与现有策略集合的冲突（保存/启用前调用）。
 * @param candidate 待保存/启用的策略
 * @param existing 现有策略集合（应已剔除 candidate 自身或含旧版本）
 */
export function detectConflicts(
  candidate: SecurityPolicyRule,
  existing: SecurityPolicyRule[]
): PolicyConflict[] {
  const conflicts: PolicyConflict[] = []
  const others = existing.filter((p) => p.id !== candidate.id)

  // 1. 同分类下优先级重复。
  // 有意不按 enabled 过滤（与下方 allow_deny 的 enabled 门槛不同）：优先级是同分类内的排序语义，
  // 与启停无关，重复优先级即便当前停用，启用后仍会造成排序歧义，故一律提示。
  const samePriority = others.filter((p) => p.category === candidate.category && p.priority === candidate.priority)
  if (samePriority.length > 0) {
    conflicts.push({
      type: 'duplicate_priority',
      message: `分类「${candidate.category}」下已存在优先级 ${candidate.priority} 的策略：${samePriority.map((p) => p.name).join('、')}`,
      conflictWith: samePriority.map((p) => p.id)
    })
  }

  // 2. 适用范围重叠且动作对立（一个 allow 系、一个 deny）
  if (candidate.enabled) {
    const allowLike: SecurityPolicyRule['action'][] = ['allow', 'allow_and_log']
    const isCandAllow = allowLike.includes(candidate.action)
    const isCandDeny = candidate.action === 'deny'
    if (isCandAllow || isCandDeny) {
      const opposing = others.filter((p) => {
        if (!p.enabled) return false
        const pAllow = allowLike.includes(p.action)
        const pDeny = p.action === 'deny'
        const opposite = (isCandAllow && pDeny) || (isCandDeny && pAllow)
        return opposite && scopeOverlaps(candidate, p)
      })
      if (opposing.length > 0) {
        conflicts.push({
          type: 'allow_deny',
          message: `与以下策略在相同适用范围内动作对立（允许 vs 拒绝），需明确优先级：${opposing.map((p) => p.name).join('、')}`,
          conflictWith: opposing.map((p) => p.id)
        })
      }
    }
  }

  return conflicts
}
