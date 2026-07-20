/**
 * 任务剧本 —— 全生命周期契约闭环测试
 *
 * 不碰 IndexedDB / 模型，只验证各模块间的数据结构契约一致（抓接线错误）：
 * 待确认草稿 → 启用为技能(toSkillPatch) → 相似任务命中(matchPlaybooks) →
 * 命中反馈(computeFeedbackPatch) → 自动停用 / 精炼触发(shouldRefine) 的联动。
 */
import { describe, it, expect } from 'vitest'
import type { PendingPlaybook, SkillConfig } from '../src/core/types'
import { toSkillPatch } from '../src/core/agent/playbook/promote'
import { matchPlaybooks } from '../src/core/agent/playbook/match'
import { computeFeedbackPatch, shouldAutoDisable } from '../src/core/agent/playbook/feedback'
import { shouldRefine, mergeRefined } from '../src/core/agent/playbook/refine'

/** 待确认剧本样例（模拟 capture 的产出结构） */
function draft(): PendingPlaybook {
  return {
    id: 'pb1',
    intent: '在视频站搜索并播放指定视频',
    planSteps: ['打开视频站首页', '搜索框输入关键词并回车', '进入视频详情页', '确认播放'],
    actionHints: ['搜索优先 input_text(submit:true)'],
    keywords: ['视频', '播放', '搜索'],
    sourceExample: '在B站播放某视频',
    status: 'pending',
    createdAt: Date.now()
  }
}

/** 把 toSkillPatch 的部分补全为完整 SkillConfig（补 migrateSkill 会填的缺省字段） */
function toSkill(p: Partial<SkillConfig>): SkillConfig {
  return {
    id: 's1', name: p.name!, icon: p.icon ?? '🎬', promptTemplate: '', context: 'none', builtin: false,
    code: p.code!, description: p.description ?? '', category: p.category!, status: 'enabled',
    enabled: p.enabled ?? true, riskLevel: p.riskLevel ?? 'L0', version: 'v1.0.0', capabilities: [],
    triggerRules: p.triggerRules!, permissions: {
      requiredToolIds: [], requiredMcpServerIds: [], allowedApiIds: [], allowedDomains: [],
      allowedDirectories: [], allowedRoles: [], requireApproval: false, allowAutoExecute: true
    },
    applicableAgentIds: [], timeout: 60, retryCount: 0, versions: [],
    invocationCount7d: 0, successCount7d: 0, failureCount7d: 0, playbook: p.playbook
  }
}

describe('剧本全生命周期契约闭环', () => {
  it('草稿启用后结构完整：workflow 类 + 触发词 + 剧本正文归零统计', () => {
    const patch = toSkillPatch(draft())
    expect(patch.category).toBe('workflow')
    expect(patch.enabled).toBe(true)
    expect(patch.triggerRules!.keywords).toEqual(['视频', '播放', '搜索'])
    expect(patch.playbook!.hitTotal).toBe(0)
    expect(patch.playbook!.hitSuccess).toBe(0)
    expect(patch.playbook!.planSteps).toHaveLength(4)
    // code 非空（skillService.create 要求）
    expect(patch.code).toBeTruthy()
    expect(patch.name).toBeTruthy()
  })

  it('启用后的技能能被相似任务命中', () => {
    const skill = toSkill(toSkillPatch(draft()))
    const matched = matchPlaybooks('帮我在视频站搜索并播放一个视频', [skill])
    expect(matched).toHaveLength(1)
    expect(matched[0].skill.id).toBe('s1')
  })

  it('不相关任务不命中', () => {
    const skill = toSkill(toSkillPatch(draft()))
    const matched = matchPlaybooks('帮我买一张机票', [skill])
    expect(matched).toHaveLength(0)
  })

  it('连续失败达阈值触发自动停用', () => {
    let skill = toSkill(toSkillPatch(draft()))
    let autoDisabled = false
    // 连续 3 次失败：第 3 次施加后成功率 0% < 50% 且命中数达 3
    for (let i = 0; i < 3; i++) {
      const fb = computeFeedbackPatch(skill, false)!
      autoDisabled = fb.autoDisabled
      skill = { ...skill, ...fb.patch }
    }
    expect(autoDisabled).toBe(true)
    expect(skill.enabled).toBe(false)
    expect(skill.status).toBe('disabled')
  })

  it('连续成功累计到触发点时精炼条件成立', () => {
    let skill = toSkill(toSkillPatch(draft()))
    const refinePoints: number[] = []
    for (let i = 0; i < 5; i++) {
      const fb = computeFeedbackPatch(skill, true)!
      skill = { ...skill, ...fb.patch }
      if (shouldRefine(skill.playbook!.hitTotal)) refinePoints.push(skill.playbook!.hitTotal)
    }
    // 第 5 次命中（hitTotal=5）恰好触发精炼
    expect(refinePoints).toEqual([5])
    // 全成功不应自动停用
    expect(shouldAutoDisable(skill.playbook!)).toBe(false)
  })

  it('精炼后统计保留，仍可继续命中', () => {
    let skill = toSkill(toSkillPatch(draft()))
    // 攒到 5 次成功
    for (let i = 0; i < 5; i++) {
      const fb = computeFeedbackPatch(skill, true)!
      skill = { ...skill, ...fb.patch }
    }
    // 模拟精炼：重写正文但保留统计
    const refined = mergeRefined(skill.playbook!, {
      intent: skill.playbook!.intent,
      planSteps: ['打开首页', '搜索并回车', '播放'],
      actionHints: ['先 wait 再操作']
    })
    expect(refined.hitTotal).toBe(5)
    expect(refined.hitSuccess).toBe(5)
    // 精炼后的剧本仍能命中
    const skill2 = { ...skill, playbook: refined }
    expect(matchPlaybooks('视频播放', [skill2])).toHaveLength(1)
  })
})
