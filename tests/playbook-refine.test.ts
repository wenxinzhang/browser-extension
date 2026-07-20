/**
 * 任务剧本精炼 —— 纯函数单元测试
 *
 * 覆盖不依赖模型/存储的纯逻辑：
 * - shouldRefine：命中数为触发步长整数倍时触发
 * - buildRefineDigest：摘要含意图/计划/要点
 * - mergeRefined：只替换正文三字段，保留命中统计
 */
import { describe, it, expect } from 'vitest'
import type { PlaybookBody } from '../src/core/types'
import {
  shouldRefine,
  buildRefineDigest,
  mergeRefined,
  REFINE_EVERY_HITS
} from '../src/core/agent/playbook/refine'

function pb(p: Partial<PlaybookBody>): PlaybookBody {
  return {
    intent: p.intent ?? '意图',
    planSteps: p.planSteps ?? ['步骤一', '步骤二'],
    actionHints: p.actionHints ?? ['要点'],
    hitTotal: p.hitTotal ?? 0,
    hitSuccess: p.hitSuccess ?? 0,
    lastHitAt: p.lastHitAt
  }
}

describe('shouldRefine', () => {
  it('命中数为触发步长整数倍时触发', () => {
    expect(shouldRefine(REFINE_EVERY_HITS)).toBe(true)
    expect(shouldRefine(REFINE_EVERY_HITS * 2)).toBe(true)
  })
  it('未达步长或非整数倍不触发', () => {
    expect(shouldRefine(0)).toBe(false)
    expect(shouldRefine(REFINE_EVERY_HITS - 1)).toBe(false)
    expect(shouldRefine(REFINE_EVERY_HITS + 1)).toBe(false)
  })
})

describe('buildRefineDigest', () => {
  it('含意图、计划步骤、动作要点', () => {
    const d = buildRefineDigest(pb({ intent: '播放视频', planSteps: ['打开', '搜索'], actionHints: ['用submit'] }))
    expect(d).toContain('意图：播放视频')
    expect(d).toContain('计划步骤：')
    expect(d).toContain('1. 打开')
    expect(d).toContain('动作要点：')
  })
  it('无要点时省略要点段', () => {
    const d = buildRefineDigest(pb({ actionHints: [] }))
    expect(d).not.toContain('动作要点')
  })
})

describe('mergeRefined', () => {
  it('替换正文三字段但保留命中统计', () => {
    const original = pb({ hitTotal: 5, hitSuccess: 4, lastHitAt: 999 })
    const merged = mergeRefined(original, {
      intent: '新意图',
      planSteps: ['新步骤'],
      actionHints: ['新要点']
    })
    expect(merged.intent).toBe('新意图')
    expect(merged.planSteps).toEqual(['新步骤'])
    expect(merged.actionHints).toEqual(['新要点'])
    // 命中统计原样保留
    expect(merged.hitTotal).toBe(5)
    expect(merged.hitSuccess).toBe(4)
    expect(merged.lastHitAt).toBe(999)
  })
})
