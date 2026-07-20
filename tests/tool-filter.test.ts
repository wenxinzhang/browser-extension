/**
 * 工具筛选/统计/分页纯函数单元测试
 *
 * 覆盖 toolFilter.ts：filterTools（分类/搜索/类型/风险聚合/状态组合）、
 * computeCategoryCounts、computeOverview、computeTotalPages、paginate、clampPage、isHighRisk。
 */
import { describe, it, expect } from 'vitest'
import {
  filterTools,
  computeCategoryCounts,
  computeOverview,
  computeTotalPages,
  paginate,
  clampPage,
  isHighRisk,
  type FilterCriteria
} from '../src/options/settings/tools/toolFilter'
import type { ToolConfig, ToolCategory, ToolRiskLevel, ToolStatus } from '../src/core/types'
import { emptyToolPermissions, defaultToolRuntime } from '../src/core/store/settings'

/** 构造测试用工具 */
function mk(
  name: string,
  category: ToolCategory,
  riskLevel: ToolRiskLevel,
  status: ToolStatus,
  invocationCountToday = 0
): ToolConfig {
  return {
    id: name,
    name,
    code: name,
    description: `${name} 描述`,
    category,
    status,
    enabled: status === 'enabled',
    riskLevel,
    version: 'v1.0.0',
    permissions: emptyToolPermissions(),
    runtime: defaultToolRuntime(),
    invocationCountToday
  }
}

const tools: ToolConfig[] = [
  mk('click', 'browser', 'L2', 'enabled', 10),
  mk('read_page', 'page', 'L1', 'enabled', 5),
  mk('backend-gen', 'cli', 'L3', 'disabled', 0),
  mk('db-query', 'database', 'L1', 'enabled', 3),
  mk('file-writer', 'file', 'L4', 'error', 0),
  mk('user-api', 'api', 'L1', 'enabled', 8)
]

const NONE: FilterCriteria = { category: 'all', search: '', type: 'all', risk: 'all', status: 'all' }

describe('isHighRisk', () => {
  it('L3/L4/L5 为高风险，L0-L2 非', () => {
    expect(isHighRisk('L3')).toBe(true)
    expect(isHighRisk('L5')).toBe(true)
    expect(isHighRisk('L2')).toBe(false)
  })
})

describe('filterTools', () => {
  it('无条件返回全部', () => {
    expect(filterTools(tools, NONE).length).toBe(tools.length)
  })

  it('按分类筛选', () => {
    const browser = filterTools(tools, { ...NONE, category: 'browser' })
    expect(browser.every((t) => t.category === 'browser')).toBe(true)
    expect(browser.length).toBe(1)
  })

  it('类型筛选（按分类）', () => {
    const db = filterTools(tools, { ...NONE, type: 'database' })
    expect(db.every((t) => t.category === 'database')).toBe(true)
  })

  it('风险 high 聚合 L3+', () => {
    const high = filterTools(tools, { ...NONE, risk: 'high' })
    expect(high.every((t) => isHighRisk(t.riskLevel))).toBe(true)
    expect(high.length).toBe(tools.filter((t) => ['L3', 'L4', 'L5'].includes(t.riskLevel)).length)
  })

  it('风险指定具体等级', () => {
    const l1 = filterTools(tools, { ...NONE, risk: 'L1' })
    expect(l1.every((t) => t.riskLevel === 'L1')).toBe(true)
    expect(l1.length).toBe(3)
  })

  it('状态筛选', () => {
    expect(filterTools(tools, { ...NONE, status: 'error' }).length).toBe(1)
    expect(filterTools(tools, { ...NONE, status: 'enabled' }).every((t) => t.status === 'enabled')).toBe(true)
  })

  it('搜索命中名称/标识/描述，大小写不敏感', () => {
    expect(filterTools(tools, { ...NONE, search: 'CLICK' }).some((t) => t.name === 'click')).toBe(true)
    expect(filterTools(tools, { ...NONE, search: '描述' }).length).toBe(tools.length)
  })

  it('组合筛选取交集', () => {
    const r = filterTools(tools, { ...NONE, category: 'database', status: 'enabled' })
    expect(r.every((t) => t.category === 'database' && t.status === 'enabled')).toBe(true)
  })

  it('无命中返回空', () => {
    expect(filterTools(tools, { ...NONE, search: '不存在zzz' }).length).toBe(0)
  })
})

describe('computeCategoryCounts', () => {
  it('all 等于总数，各分类之和等于总数', () => {
    const c = computeCategoryCounts(tools)
    expect(c.all).toBe(tools.length)
    const sum = c.cli + c.api + c.database + c.file + c.page + c.browser + c.external
    expect(sum).toBe(tools.length)
  })

  it('空数组全为 0', () => {
    const c = computeCategoryCounts([])
    expect(c.all).toBe(0)
    expect(c.cli).toBe(0)
  })
})

describe('computeOverview', () => {
  it('统计与逐项计算一致', () => {
    const o = computeOverview(tools)
    expect(o.total).toBe(tools.length)
    expect(o.enabled).toBe(tools.filter((t) => t.enabled).length)
    expect(o.highRisk).toBe(tools.filter((t) => isHighRisk(t.riskLevel)).length)
    expect(o.invocationsToday).toBe(tools.reduce((n, t) => n + (t.invocationCountToday ?? 0), 0))
  })

  it('空数组统计为 0', () => {
    const o = computeOverview([])
    expect(o.total).toBe(0)
    expect(o.invocationsToday).toBe(0)
  })
})

describe('computeTotalPages / paginate / clampPage', () => {
  it('总页数向上取整且至少 1', () => {
    expect(computeTotalPages(0, 10)).toBe(1)
    expect(computeTotalPages(11, 10)).toBe(2)
  })

  it('分页切片正确', () => {
    const list = Array.from({ length: 25 }, (_, i) => i)
    expect(paginate(list, 1, 10)).toEqual(list.slice(0, 10))
    expect(paginate(list, 3, 10)).toEqual(list.slice(20, 25))
  })

  it('页码夹在合法范围', () => {
    expect(clampPage(0, 5)).toBe(1)
    expect(clampPage(9, 5)).toBe(5)
  })
})
