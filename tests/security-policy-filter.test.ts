/**
 * 安全策略筛选/统计/冲突检测纯函数单测（policyFilter.ts）
 */
import { describe, it, expect } from 'vitest'
import {
  matchKeyword,
  filterPolicies,
  computeCategoryCounts,
  computeTotalPages,
  clampPage,
  paginate,
  computeProtectedResourceCount,
  computeSecurityScore,
  computeStats,
  detectConflicts,
  type PolicyQuery
} from '../src/options/settings/security/policyFilter'
import type { SecurityPolicyRule } from '../src/core/types'

/** 造一条策略 */
function mk(p: Partial<SecurityPolicyRule>): SecurityPolicyRule {
  return {
    id: p.id ?? Math.random().toString(36).slice(2),
    name: p.name ?? '策略',
    code: p.code ?? 'code',
    description: p.description ?? '',
    category: p.category ?? 'access_control',
    type: p.type ?? '访问控制',
    status: p.status ?? 'enabled',
    enabled: p.enabled ?? true,
    riskLevel: p.riskLevel ?? 'L2',
    priority: p.priority ?? 1,
    scope: p.scope ?? {
      userIds: [],
      roleIds: [],
      departmentIds: [],
      projectIds: [],
      agentIds: [],
      skillIds: [],
      toolIds: [],
      mcpServerIds: [],
      dataSourceIds: [],
      directories: [],
      domains: [],
      apiIds: []
    },
    conditions: p.conditions ?? [],
    action: p.action ?? 'allow',
    approval: p.approval ?? { required: false, approverRoleIds: [], approverUserIds: [] },
    version: p.version ?? 'v1',
    createdAt: p.createdAt ?? '2025-01-01T00:00:00.000Z',
    updatedAt: p.updatedAt ?? '2025-01-01T00:00:00.000Z',
    ...p
  }
}

const baseQuery: PolicyQuery = { category: 'access_control', status: 'all', keyword: '' }

describe('matchKeyword', () => {
  it('空关键词全匹配', () => {
    expect(matchKeyword(mk({ name: 'x' }), '')).toBe(true)
  })
  it('匹配名称/说明/类型', () => {
    const p = mk({ name: '管理员全权限', description: '角色权限', type: '角色权限' })
    expect(matchKeyword(p, '管理员')).toBe(true)
    expect(matchKeyword(p, '角色')).toBe(true)
    expect(matchKeyword(p, '不存在')).toBe(false)
  })
  it('匹配适用范围文本（忽略大小写）', () => {
    const p = mk({ scope: { ...mk({}).scope, domains: ['Example.COM'] } })
    expect(matchKeyword(p, 'example.com')).toBe(true)
  })
})

describe('filterPolicies', () => {
  const policies = [
    mk({ category: 'access_control', status: 'enabled', name: 'A' }),
    mk({ category: 'access_control', status: 'disabled', name: 'B' }),
    mk({ category: 'data_protection', status: 'enabled', name: 'C' })
  ]
  it('按分类过滤', () => {
    expect(filterPolicies(policies, baseQuery).map((p) => p.name)).toEqual(['A', 'B'])
  })
  it('分类+状态组合', () => {
    expect(filterPolicies(policies, { ...baseQuery, status: 'enabled' }).map((p) => p.name)).toEqual(['A'])
  })
  it('分类+关键词组合', () => {
    expect(filterPolicies(policies, { ...baseQuery, keyword: 'B' }).map((p) => p.name)).toEqual(['B'])
  })
})

describe('computeCategoryCounts', () => {
  it('统计各分类计数', () => {
    const counts = computeCategoryCounts([
      mk({ category: 'access_control' }),
      mk({ category: 'access_control' }),
      mk({ category: 'behavior_audit' })
    ])
    expect(counts.access_control).toBe(2)
    expect(counts.behavior_audit).toBe(1)
    expect(counts.data_protection).toBe(0)
  })
})

describe('分页', () => {
  it('computeTotalPages 至少 1 页', () => {
    expect(computeTotalPages(0, 10)).toBe(1)
    expect(computeTotalPages(25, 10)).toBe(3)
  })
  it('clampPage 钳制区间', () => {
    expect(clampPage(0, 3)).toBe(1)
    expect(clampPage(5, 3)).toBe(3)
    expect(clampPage(2, 3)).toBe(2)
  })
  it('paginate 取页', () => {
    const items = [1, 2, 3, 4, 5]
    expect(paginate(items, 1, 2)).toEqual([1, 2])
    expect(paginate(items, 3, 2)).toEqual([5])
  })
})

describe('computeProtectedResourceCount', () => {
  it('仅统计启用策略并跨域去重', () => {
    const s = mk({}).scope
    const a = mk({ enabled: true, scope: { ...s, toolIds: ['t1', 't2'], domains: ['d1'] } })
    const b = mk({ enabled: true, scope: { ...s, toolIds: ['t2'], skillIds: ['t1'] } }) // t2 与 a 重复；skill:t1 与 tool:t1 不同名空间
    const c = mk({ enabled: false, scope: { ...s, toolIds: ['t9'] } }) // 停用不计
    // tool:t1, tool:t2, domain:d1, skill:t1 = 4
    expect(computeProtectedResourceCount([a, b, c])).toBe(4)
  })
})

describe('computeSecurityScore', () => {
  it('无策略为 0', () => {
    expect(computeSecurityScore([], 0)).toBe(0)
  })
  it('全启用且强动作且有拦截接近满分', () => {
    const s = mk({}).scope
    const strong = mk({ enabled: true, action: 'deny', description: '说明', scope: { ...s, toolIds: ['t1'] } })
    expect(computeSecurityScore([strong], 5)).toBe(100)
  })
  it('无拦截时拦截健康度降为 0.6 基线', () => {
    const s = mk({}).scope
    const strong = mk({ enabled: true, action: 'deny', description: '说明', scope: { ...s, toolIds: ['t1'] } })
    // 40 + 25 + 0.6*20 + 15 = 92
    expect(computeSecurityScore([strong], 0)).toBe(92)
  })
})

describe('computeStats', () => {
  it('enabledCount 只数 status===enabled', () => {
    const stats = computeStats([mk({ status: 'enabled' }), mk({ status: 'disabled' })], 3)
    expect(stats.enabledCount).toBe(1)
    expect(stats.blockedToday).toBe(3)
  })
})

describe('detectConflicts', () => {
  it('同分类重复优先级冲突', () => {
    const existing = [mk({ id: 'a', category: 'access_control', priority: 2, name: '甲' })]
    const cand = mk({ id: 'b', category: 'access_control', priority: 2 })
    const conflicts = detectConflicts(cand, existing)
    expect(conflicts.some((c) => c.type === 'duplicate_priority')).toBe(true)
  })
  it('范围重叠且动作对立冲突', () => {
    const s = mk({}).scope
    const existing = [
      mk({ id: 'a', priority: 1, enabled: true, action: 'deny', scope: { ...s, toolIds: ['t1'] }, name: '拒绝T1' })
    ]
    const cand = mk({ id: 'b', priority: 2, enabled: true, action: 'allow', scope: { ...s, toolIds: ['t1'] } })
    const conflicts = detectConflicts(cand, existing)
    expect(conflicts.some((c) => c.type === 'allow_deny')).toBe(true)
  })
  it('无重叠不冲突', () => {
    const s = mk({}).scope
    const existing = [mk({ id: 'a', priority: 1, enabled: true, action: 'deny', scope: { ...s, toolIds: ['t1'] } })]
    const cand = mk({ id: 'b', priority: 2, enabled: true, action: 'allow', scope: { ...s, toolIds: ['t2'] } })
    expect(detectConflicts(cand, existing)).toEqual([])
  })
  it('排除自身 id', () => {
    const cand = mk({ id: 'same', category: 'access_control', priority: 2 })
    const existing = [mk({ id: 'same', category: 'access_control', priority: 2 })]
    expect(detectConflicts(cand, existing)).toEqual([])
  })
})
