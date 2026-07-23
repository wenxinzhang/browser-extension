/**
 * Skills 筛选/统计/分页纯函数单元测试
 *
 * 覆盖 skillFilter.ts：filterSkills（分类/搜索/类型/风险聚合/状态/智能体组合）、
 * computeCategoryCounts、computeOverview、computeTotalPages、paginate、clampPage、isHighRisk。
 * 数据夹具复用 buildSeedSkills（12 条，覆盖全部分类与多种风险/状态）。
 */
import { describe, it, expect } from 'vitest'
import {
  filterSkills,
  filterByTab,
  computeCategoryCounts,
  computeOverview,
  computeTabCounts,
  computeTotalPages,
  paginate,
  clampPage,
  isHighRisk,
  type FilterCriteria
} from '../src/options/settings/skills/skillFilter'
import { buildSeedSkills } from '../src/core/skills/seed'

const seeds = buildSeedSkills(1_700_000_000_000)

/** 无筛选基准条件 */
const NONE: FilterCriteria = {
  category: 'all',
  search: '',
  type: 'all',
  risk: 'all',
  status: 'all',
  agent: 'all'
}

describe('isHighRisk', () => {
  it('L3/L4/L5 为高风险，L0-L2 非', () => {
    expect(isHighRisk('L3')).toBe(true)
    expect(isHighRisk('L4')).toBe(true)
    expect(isHighRisk('L5')).toBe(true)
    expect(isHighRisk('L2')).toBe(false)
    expect(isHighRisk('L0')).toBe(false)
  })
})

describe('filterSkills', () => {
  it('无条件返回全部', () => {
    expect(filterSkills(seeds, NONE).length).toBe(seeds.length)
  })

  it('按分类筛选', () => {
    const cli = filterSkills(seeds, { ...NONE, category: 'cli' })
    expect(cli.length).toBeGreaterThan(0)
    expect(cli.every((s) => s.category === 'cli')).toBe(true)
  })

  it('风险 high 聚合 L3+', () => {
    const high = filterSkills(seeds, { ...NONE, risk: 'high' })
    expect(high.every((s) => isHighRisk(s.riskLevel))).toBe(true)
    // 与逐等级并集一致
    const union = seeds.filter((s) => ['L3', 'L4', 'L5'].includes(s.riskLevel))
    expect(high.length).toBe(union.length)
  })

  it('风险指定具体等级', () => {
    const l1 = filterSkills(seeds, { ...NONE, risk: 'L1' })
    expect(l1.every((s) => s.riskLevel === 'L1')).toBe(true)
  })

  it('状态筛选', () => {
    const disabled = filterSkills(seeds, { ...NONE, status: 'disabled' })
    expect(disabled.every((s) => s.status === 'disabled')).toBe(true)
  })

  it('能力类型筛选', () => {
    const db = filterSkills(seeds, { ...NONE, type: 'database' })
    expect(db.every((s) => s.capabilities.some((c) => c.type === 'database'))).toBe(true)
  })

  it('智能体筛选', () => {
    const planner = filterSkills(seeds, { ...NONE, agent: 'planner' })
    expect(planner.every((s) => s.applicableAgentIds.includes('planner'))).toBe(true)
  })

  it('搜索命中名称/标识/关键词，大小写不敏感', () => {
    const r = filterSkills(seeds, { ...NONE, search: '后端' })
    expect(r.some((s) => s.name.includes('后端'))).toBe(true)
    const byCode = filterSkills(seeds, { ...NONE, search: 'DEPT-DATA-QUERY' })
    expect(byCode.some((s) => s.code === 'dept-data-query')).toBe(true)
  })

  it('组合筛选取交集', () => {
    const r = filterSkills(seeds, { ...NONE, category: 'operation', status: 'enabled' })
    expect(r.every((s) => s.category === 'operation' && s.status === 'enabled')).toBe(true)
  })

  it('无命中返回空', () => {
    expect(filterSkills(seeds, { ...NONE, search: '不存在的技能zzz' }).length).toBe(0)
  })
})

describe('computeCategoryCounts', () => {
  it('all 等于总数，各分类之和等于总数', () => {
    const c = computeCategoryCounts(seeds)
    expect(c.all).toBe(seeds.length)
    const sum = c.query + c.generation + c.operation + c.cli + c.decision + c.workflow
    expect(sum).toBe(seeds.length)
  })

  it('空数组全为 0', () => {
    const c = computeCategoryCounts([])
    expect(c.all).toBe(0)
    expect(c.query).toBe(0)
  })
})

describe('computeOverview', () => {
  it('统计与逐项计算一致', () => {
    const o = computeOverview(seeds)
    expect(o.total).toBe(seeds.length)
    expect(o.enabled).toBe(seeds.filter((s) => s.enabled).length)
    expect(o.highRisk).toBe(seeds.filter((s) => isHighRisk(s.riskLevel)).length)
    const inv = seeds.reduce((n, s) => n + s.invocationCount7d, 0)
    expect(o.invocations7d).toBe(inv)
    expect(o.failureRate).toBeGreaterThanOrEqual(0)
    expect(o.failureRate).toBeLessThanOrEqual(1)
  })

  it('无调用时失败率为 0（不产生 NaN）', () => {
    const o = computeOverview([])
    expect(o.failureRate).toBe(0)
    expect(Number.isNaN(o.failureRate)).toBe(false)
  })
})

describe('computeTotalPages / paginate / clampPage', () => {
  it('总页数向上取整且至少 1', () => {
    expect(computeTotalPages(0, 10)).toBe(1)
    expect(computeTotalPages(10, 10)).toBe(1)
    expect(computeTotalPages(11, 10)).toBe(2)
    expect(computeTotalPages(25, 10)).toBe(3)
  })

  it('分页切片正确', () => {
    const list = Array.from({ length: 25 }, (_, i) => i)
    expect(paginate(list, 1, 10)).toEqual(list.slice(0, 10))
    expect(paginate(list, 3, 10)).toEqual(list.slice(20, 25))
    expect(paginate(list, 4, 10)).toEqual([])
  })

  it('页码夹在合法范围', () => {
    expect(clampPage(0, 5)).toBe(1)
    expect(clampPage(3, 5)).toBe(3)
    expect(clampPage(9, 5)).toBe(5)
  })
})

describe('filterByTab / computeTabCounts', () => {
  // 造两条内置 + 复用种子（种子均为非内置自定义技能）
  const builtinA = { ...seeds[0], id: 'b-a', code: 'b-a', builtin: true }
  const builtinB = { ...seeds[1], id: 'b-b', code: 'b-b', builtin: true }
  const mixed = [builtinA, builtinB, ...seeds]

  it('installed 页签只含非内置技能', () => {
    const r = filterByTab(mixed, 'installed')
    expect(r.every((s) => !s.builtin)).toBe(true)
    expect(r.length).toBe(seeds.length)
  })

  it('builtin 页签只含内置技能', () => {
    const r = filterByTab(mixed, 'builtin')
    expect(r.every((s) => s.builtin)).toBe(true)
    expect(r.length).toBe(2)
  })

  it('market / imports 页签本地无数据，恒为空', () => {
    expect(filterByTab(mixed, 'market')).toEqual([])
    expect(filterByTab(mixed, 'imports')).toEqual([])
  })

  it('computeTabCounts：installed=非内置数、builtin=内置数、market/imports=0', () => {
    const c = computeTabCounts(mixed)
    expect(c.installed).toBe(seeds.length)
    expect(c.builtin).toBe(2)
    expect(c.market).toBe(0)
    expect(c.imports).toBe(0)
  })

  it('installed + builtin 之和等于总数（分区不重不漏）', () => {
    const c = computeTabCounts(mixed)
    expect(c.installed + c.builtin).toBe(mixed.length)
  })
})
