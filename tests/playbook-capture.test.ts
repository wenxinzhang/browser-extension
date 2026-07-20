/**
 * 任务剧本捕获 —— 纯函数单元测试
 *
 * 只覆盖不依赖模型/存储的纯函数：
 * - isWorthCapturing：需同时有规划与成功动作才值得沉淀
 * - buildStepsDigest：摘要含任务目标 / 规划思路 / 动作序列
 * - parseCaptureJson：容错解析模型 JSON（围栏剥离、缺字段判无效、去重截断）
 * - cleanKeywords：去空去重限量
 */
import { describe, it, expect } from 'vitest'
import type { AgentStep } from '../src/core/types'
import type { PendingPlaybook } from '../src/core/types'
import {
  isWorthCapturing,
  buildStepsDigest,
  parseCaptureJson,
  cleanKeywords,
  keywordSimilarity,
  mergeIntoPending,
  DEDUP_SIMILARITY
} from '../src/core/agent/playbook/capture'

/** 构造一个步骤 */
function step(p: Partial<AgentStep>): AgentStep {
  return {
    id: Math.random().toString(36).slice(2),
    agent: p.agent ?? 'navigator',
    thinking: p.thinking ?? '',
    action: p.action,
    result: p.result,
    status: p.status ?? 'success',
    createdAt: Date.now()
  }
}

describe('isWorthCapturing', () => {
  it('同时有规划与成功动作时值得沉淀', () => {
    const steps = [
      step({ agent: 'planner', thinking: '先搜索再播放' }),
      step({ agent: 'navigator', action: { name: 'input_text', params: {} }, status: 'success' })
    ]
    expect(isWorthCapturing(steps)).toBe(true)
  })

  it('只有规划、无成功动作时不沉淀', () => {
    const steps = [step({ agent: 'planner', thinking: '先搜索再播放' })]
    expect(isWorthCapturing(steps)).toBe(false)
  })

  it('动作全部失败时不沉淀', () => {
    const steps = [
      step({ agent: 'planner', thinking: '计划' }),
      step({ agent: 'navigator', action: { name: 'click', params: {} }, status: 'error' })
    ]
    expect(isWorthCapturing(steps)).toBe(false)
  })
})

describe('buildStepsDigest', () => {
  it('包含任务目标、规划思路与动作序列', () => {
    const steps = [
      step({ agent: 'planner', thinking: '1. 打开B站 2. 搜索 3. 播放' }),
      step({ agent: 'navigator', thinking: '输入关键词', action: { name: 'input_text', params: { query: 'x' } } }),
      step({ agent: 'navigator', thinking: '点击播放', action: { name: 'click', params: { index: 3 } } })
    ]
    const digest = buildStepsDigest('在B站播放某视频', steps)
    expect(digest).toContain('任务目标：在B站播放某视频')
    expect(digest).toContain('规划思路：')
    expect(digest).toContain('实际动作序列：')
    expect(digest).toContain('input_text')
    expect(digest).toContain('click')
  })

  it('无动作时不输出动作序列段', () => {
    const steps = [step({ agent: 'planner', thinking: '计划' })]
    const digest = buildStepsDigest('目标', steps)
    expect(digest).not.toContain('实际动作序列')
  })
})

describe('parseCaptureJson', () => {
  it('解析正常 JSON 对象', () => {
    const raw = '{"intent":"搜索并播放视频","planSteps":["打开首页","搜索","播放"],"actionHints":["用input_text"],"keywords":["视频","播放"]}'
    const d = parseCaptureJson(raw)
    expect(d).not.toBeNull()
    expect(d!.intent).toBe('搜索并播放视频')
    expect(d!.planSteps).toHaveLength(3)
    expect(d!.keywords).toContain('视频')
  })

  it('剥离 ```json 代码围栏', () => {
    const raw = '```json\n{"intent":"意图","planSteps":["步骤一"]}\n```'
    const d = parseCaptureJson(raw)
    expect(d).not.toBeNull()
    expect(d!.intent).toBe('意图')
  })

  it('容忍 JSON 前后的多余文字', () => {
    const raw = '好的，结果如下：{"intent":"意图","planSteps":["步骤"]} 以上。'
    expect(parseCaptureJson(raw)).not.toBeNull()
  })

  it('缺 intent 判为无效', () => {
    expect(parseCaptureJson('{"planSteps":["步骤"]}')).toBeNull()
  })

  it('缺 planSteps 判为无效', () => {
    expect(parseCaptureJson('{"intent":"意图","planSteps":[]}')).toBeNull()
  })

  it('非 JSON 返回 null', () => {
    expect(parseCaptureJson('这不是 JSON')).toBeNull()
  })

  it('planSteps 去重并限量到 6 条', () => {
    const many = JSON.stringify({
      intent: '意图',
      planSteps: ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    })
    const d = parseCaptureJson(many)
    expect(d!.planSteps).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })
})

describe('cleanKeywords', () => {
  it('去空、去重、限量到 6', () => {
    expect(cleanKeywords(['a', '', ' a ', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual([
      'a', 'b', 'c', 'd', 'e', 'f'
    ])
  })

  it('非数组返回空', () => {
    expect(cleanKeywords('x')).toEqual([])
    expect(cleanKeywords(undefined)).toEqual([])
  })
})

describe('keywordSimilarity', () => {
  it('完全相同为 1', () => {
    expect(keywordSimilarity(['搜索', '百度'], ['百度', '搜索'])).toBe(1)
  })

  it('大小写与空白归一后仍算命中', () => {
    expect(keywordSimilarity(['Baidu', ' 搜索 '], ['baidu', '搜索'])).toBe(1)
  })

  it('部分重合按 Jaccard 计算（交集/并集）', () => {
    // 交集 {搜索}=1，并集 {搜索,百度,视频}=3 → 1/3
    expect(keywordSimilarity(['搜索', '百度'], ['搜索', '视频'])).toBeCloseTo(1 / 3)
  })

  it('任一为空返回 0（无关键词不误判同类）', () => {
    expect(keywordSimilarity([], ['搜索'])).toBe(0)
    expect(keywordSimilarity(['搜索'], [])).toBe(0)
  })

  it('同类搜索剧本共享半数词判为同类（达阈值）', () => {
    // 交集 {搜索,百度}=2，并集 {搜索,百度,关键词,检索}=4 → 0.5，恰达阈值
    const sim = keywordSimilarity(['搜索', '百度', '关键词'], ['搜索', '百度', '检索'])
    expect(sim).toBeGreaterThanOrEqual(DEDUP_SIMILARITY)
  })

  it('仅共享少量词不判为同类（低于阈值）', () => {
    // 1/3 ≈ 0.33 < 0.5
    expect(keywordSimilarity(['搜索', '百度'], ['搜索', '视频'])).toBeLessThan(DEDUP_SIMILARITY)
  })
})

describe('mergeIntoPending', () => {
  const base: PendingPlaybook = {
    id: 'p1',
    intent: '在搜索引擎检索目标内容',
    planSteps: ['打开首页', '输入关键词', '提交'],
    actionHints: ['input_text 带 submit'],
    keywords: ['搜索', '百度'],
    sourceExample: undefined,
    sourceTaskId: 't1',
    status: 'pending',
    createdAt: 1000
  }

  it('并集关键词、保留已有意图与步骤、刷新时间', () => {
    const draft = {
      intent: '搜索并检索',
      planSteps: ['另一套步骤'],
      actionHints: [],
      keywords: ['百度', '检索']
    }
    const merged = mergeIntoPending(base, draft, '搜索凡人修仙传')
    expect(merged.keywords).toEqual(['搜索', '百度', '检索'])
    expect(merged.intent).toBe(base.intent) // 意图保持稳定
    expect(merged.planSteps).toEqual(base.planSteps)
    expect(merged.sourceExample).toBe('搜索凡人修仙传') // 原缺样例则补上
    expect(merged.createdAt).toBeGreaterThan(base.createdAt)
    expect(merged.id).toBe('p1') // 原地更新，不新增
  })

  it('命中次数累加（旧数据缺省视为 1）', () => {
    const draft = { intent: '', planSteps: [], actionHints: [], keywords: [] }
    // base 无 hitCount 字段，视为 1 → 合并后为 2
    expect(mergeIntoPending(base, draft).hitCount).toBe(2)
    // 已有 hitCount 则在其上 +1
    expect(mergeIntoPending({ ...base, hitCount: 2 }, draft).hitCount).toBe(3)
  })

  it('原有样例不被新样例覆盖', () => {
    const withEx = { ...base, sourceExample: '原样例' }
    const merged = mergeIntoPending(
      withEx,
      { intent: '', planSteps: [], actionHints: [], keywords: [] },
      '新样例'
    )
    expect(merged.sourceExample).toBe('原样例')
  })
})
