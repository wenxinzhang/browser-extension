/**
 * 任务剧本转正 —— 纯函数单元测试
 *
 * 只覆盖不依赖模型/存储的纯函数：
 * - toCode：意图生成 slug（英文正常化、中文回退随机、始终带前缀）
 * - toSkillPatch：草稿转 workflow 类技能补丁（分类/启用/触发规则/剧本正文映射）
 */
import { describe, it, expect } from 'vitest'
import type { PendingPlaybook } from '../src/core/types'
import {
  toCode,
  toSkillPatch,
  isPromotable,
  AUTO_ENABLE_HITS
} from '../src/core/agent/playbook/promote'

/** 构造一条待确认剧本 */
function mk(p: Partial<PendingPlaybook> = {}): PendingPlaybook {
  return {
    id: 'p1',
    intent: p.intent ?? '在搜索引擎检索目标内容',
    planSteps: p.planSteps ?? ['打开首页', '输入关键词', '提交'],
    actionHints: p.actionHints ?? ['input_text 带 submit'],
    keywords: p.keywords ?? ['搜索', '百度'],
    sourceExample: p.sourceExample,
    sourceTaskId: p.sourceTaskId,
    status: p.status ?? 'pending',
    hitCount: p.hitCount,
    createdAt: p.createdAt ?? 1000
  }
}

describe('toCode', () => {
  it('英文意图正常化为 slug 且带 playbook- 前缀', () => {
    const code = toCode('Search on Google')
    expect(code.startsWith('playbook-search-on-google-')).toBe(true)
  })

  it('中文意图无字母数字时回退随机，仍带前缀', () => {
    const code = toCode('搜索并检索')
    expect(code.startsWith('playbook-')).toBe(true)
    // 不含未转义中文
    expect(/[一-龥]/.test(code)).toBe(false)
  })

  it('两次调用不重复（尾部随机）', () => {
    expect(toCode('same intent')).not.toBe(toCode('same intent'))
  })
})

describe('toSkillPatch', () => {
  it('映射为 workflow 类、启用、L0，触发规则与剧本正文正确', () => {
    const patch = toSkillPatch(mk())
    expect(patch.category).toBe('workflow')
    expect(patch.enabled).toBe(true)
    expect(patch.riskLevel).toBe('L0')
    expect(patch.triggerRules?.keywords).toEqual(['搜索', '百度'])
    expect(patch.triggerRules?.autoTrigger).toBe(true)
    expect(patch.playbook?.intent).toBe('在搜索引擎检索目标内容')
    expect(patch.playbook?.planSteps).toHaveLength(3)
    expect(patch.playbook?.hitTotal).toBe(0)
  })

  it('超长意图截断为技能名（≤30 + 省略号）', () => {
    const longIntent = '一'.repeat(50)
    const patch = toSkillPatch(mk({ intent: longIntent }))
    expect(patch.name).toBe(`${'一'.repeat(30)}…`)
  })

  it('空意图回退默认技能名', () => {
    expect(toSkillPatch(mk({ intent: '' })).name).toBe('任务剧本')
  })
})

describe('AUTO_ENABLE_HITS', () => {
  it('阈值为正整数', () => {
    expect(Number.isInteger(AUTO_ENABLE_HITS)).toBe(true)
    expect(AUTO_ENABLE_HITS).toBeGreaterThan(0)
  })
})

describe('isPromotable', () => {
  it('关键词≥2 且计划步骤≥3 时可自动转正', () => {
    expect(isPromotable(mk({ keywords: ['搜索', '百度'], planSteps: ['a', 'b', 'c'] }))).toBe(true)
  })

  it('关键词不足 2 个不自动转正（过泛/单薄）', () => {
    expect(isPromotable(mk({ keywords: ['搜索'], planSteps: ['a', 'b', 'c'] }))).toBe(false)
  })

  it('计划步骤不足 3 步不自动转正', () => {
    expect(isPromotable(mk({ keywords: ['搜索', '百度'], planSteps: ['a', 'b'] }))).toBe(false)
  })
})
