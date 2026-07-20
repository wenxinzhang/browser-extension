/**
 * 运行日志筛选/统计/分页纯函数单测（logFilter.ts）
 */
import { describe, it, expect } from 'vitest'
import {
  matchLog,
  filterLogs,
  sortLogs,
  computeTotalPages,
  paginate,
  clampPage,
  computeCategoryCounts,
  computeStats,
  startOfDay
} from '../src/options/settings/logs/logFilter'
import type { RunLog } from '../src/core/types'

/** 造一条日志 */
function mk(p: Partial<RunLog>): RunLog {
  return {
    id: p.id ?? Math.random().toString(36).slice(2),
    category: p.category ?? 'conversation',
    level: p.level ?? 'info',
    status: p.status ?? 'success',
    module: p.module ?? '智能体对话',
    summary: p.summary ?? '摘要',
    startedAt: p.startedAt ?? 1_700_000_000_000,
    source: p.source ?? 'aggregated',
    createdAt: p.createdAt ?? 1_700_000_000_000,
    ...p
  }
}

describe('matchLog / filterLogs', () => {
  const logs: RunLog[] = [
    mk({ id: 'a', category: 'conversation', level: 'info', status: 'success', module: '智能体对话', summary: '优化模型训练', agentName: 'AG-UI', requestId: 'req-1', startedAt: 1000 }),
    mk({ id: 'b', category: 'skill', level: 'error', status: 'failed', module: 'Skill 调用', summary: '后端代码生成失败', startedAt: 2000 }),
    mk({ id: 'c', category: 'tool', level: 'info', status: 'success', module: '工具执行', summary: '点击按钮', startedAt: 3000 })
  ]

  it('按分类', () => {
    expect(filterLogs(logs, { category: 'skill' }).map((l) => l.id)).toEqual(['b'])
  })
  it('按级别', () => {
    expect(filterLogs(logs, { level: 'error' }).map((l) => l.id)).toEqual(['b'])
  })
  it('按状态', () => {
    expect(filterLogs(logs, { status: 'failed' }).map((l) => l.id)).toEqual(['b'])
  })
  it('按模块', () => {
    expect(filterLogs(logs, { module: '工具执行' }).map((l) => l.id)).toEqual(['c'])
  })
  it('关键词匹配 summary/agentName/requestId，大小写不敏感', () => {
    expect(filterLogs(logs, { keyword: '优化' }).map((l) => l.id)).toEqual(['a'])
    expect(filterLogs(logs, { keyword: 'ag-ui' }).map((l) => l.id)).toEqual(['a'])
    expect(filterLogs(logs, { keyword: 'REQ-1' }).map((l) => l.id)).toEqual(['a'])
  })
  it('时间区间（含端点）', () => {
    expect(filterLogs(logs, { startTime: 2000, endTime: 3000 }).map((l) => l.id)).toEqual(['b', 'c'])
  })
  it('组合条件取交集', () => {
    expect(filterLogs(logs, { category: 'tool', status: 'success' }).map((l) => l.id)).toEqual(['c'])
  })
  it('无命中返回空', () => {
    expect(filterLogs(logs, { keyword: '不存在zzz' })).toEqual([])
  })
  it('category=error 为跨分类聚合：命中所有 error 级/失败日志', () => {
    // b 是 skill 分类但 level=error/status=failed，应被 error 维度命中
    const r = filterLogs(logs, { category: 'error' })
    expect(r.map((l) => l.id)).toEqual(['b'])
  })
})

describe('computeCategoryCounts · error 跨分类聚合', () => {
  it('error 计数含非 error 分类的失败项', () => {
    const c = computeCategoryCounts([
      mk({ category: 'skill', status: 'failed', level: 'error' }),
      mk({ category: 'tool', status: 'timeout' }),
      mk({ category: 'error', level: 'error' }),
      mk({ category: 'conversation', status: 'success' })
    ])
    expect(c.skill).toBe(1)
    expect(c.tool).toBe(1)
    // 2 个跨分类失败(skill+tool) + 1 个 error 分类 = 3
    expect(c.error).toBe(3)
  })
})

describe('sortLogs', () => {
  const logs = [mk({ id: 'a', startedAt: 1000 }), mk({ id: 'b', startedAt: 3000 }), mk({ id: 'c', startedAt: 2000 })]
  it('默认倒序', () => {
    expect(sortLogs(logs).map((l) => l.id)).toEqual(['b', 'c', 'a'])
  })
  it('升序', () => {
    expect(sortLogs(logs, 'asc').map((l) => l.id)).toEqual(['a', 'c', 'b'])
  })
  it('不修改原数组', () => {
    const copy = [...logs]
    sortLogs(logs)
    expect(logs).toEqual(copy)
  })
})

describe('分页', () => {
  it('总页数向上取整且至少 1', () => {
    expect(computeTotalPages(0, 10)).toBe(1)
    expect(computeTotalPages(25, 10)).toBe(3)
  })
  it('切片正确', () => {
    const list = Array.from({ length: 25 }, (_, i) => i)
    expect(paginate(list, 3, 10)).toEqual(list.slice(20, 25))
    expect(paginate(list, 4, 10)).toEqual([])
  })
  it('页码夹取', () => {
    expect(clampPage(0, 5)).toBe(1)
    expect(clampPage(9, 5)).toBe(5)
  })
})

describe('computeCategoryCounts', () => {
  it('各分类计数', () => {
    const c = computeCategoryCounts([
      mk({ category: 'conversation' }),
      mk({ category: 'conversation' }),
      mk({ category: 'error' })
    ])
    expect(c.conversation).toBe(2)
    expect(c.error).toBe(1)
    expect(c.tool).toBe(0)
  })
})

describe('computeStats', () => {
  const now = startOfDay(1_700_000_000_000) + 5 * 3600_000 // 今天某时刻
  const today = startOfDay(now) + 1000
  const yesterday = startOfDay(now) - 3600_000

  it('今日维度统计与成功率/平均耗时', () => {
    const logs = [
      mk({ startedAt: today, status: 'success', duration: 100 }),
      mk({ startedAt: today, status: 'failed', level: 'error', duration: 300 }),
      mk({ startedAt: today, status: 'running' }), // 执行中：不计入完成/平均
      mk({ startedAt: yesterday, status: 'success', duration: 999 }) // 昨天：不计入今日
    ]
    const s = computeStats(logs, 30, now)
    expect(s.todayTotal).toBe(3)
    expect(s.todayErrors).toBe(1)
    expect(s.avgDurationMs).toBe(200) // (100+300)/2
    expect(s.successRate).toBeCloseTo(0.5) // 1 成功 / 2 完成
    expect(s.retentionDays).toBe(30)
  })

  it('无今日完成日志时不产生 NaN', () => {
    const s = computeStats([mk({ startedAt: yesterday, status: 'success', duration: 5 })], 30, now)
    expect(s.todayTotal).toBe(0)
    expect(s.avgDurationMs).toBe(0)
    expect(s.successRate).toBe(0)
    expect(Number.isNaN(s.successRate)).toBe(false)
  })
})
