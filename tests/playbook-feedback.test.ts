/**
 * 任务剧本命中反馈 —— 纯决策函数单元测试
 *
 * 覆盖不依赖存储的纯逻辑：
 * - applyOutcome：命中累加 / 成功累加 / 更新 lastHitAt
 * - shouldAutoDisable：命中数与成功率双阈值边界
 * - computeFeedbackPatch：统计累加 / 自动停用补丁 / 无 playbook 返回 null
 */
import { describe, it, expect } from 'vitest'
import type { PlaybookBody, SkillConfig } from '../src/core/types'
import {
  applyOutcome,
  shouldAutoDisable,
  computeFeedbackPatch,
  AUTO_DISABLE_MIN_HITS
} from '../src/core/agent/playbook/feedback'

function pb(p: Partial<PlaybookBody>): PlaybookBody {
  return {
    intent: p.intent ?? '意图',
    planSteps: p.planSteps ?? ['步骤'],
    actionHints: p.actionHints ?? [],
    hitTotal: p.hitTotal ?? 0,
    hitSuccess: p.hitSuccess ?? 0,
    lastHitAt: p.lastHitAt
  }
}

function skill(p: Partial<SkillConfig>): SkillConfig {
  return {
    id: p.id ?? 'x', name: '剧本', icon: '🎬', promptTemplate: '', context: 'none', builtin: false,
    code: 'pb', description: '', category: 'workflow', status: 'enabled', enabled: p.enabled ?? true,
    riskLevel: 'L0', version: 'v1.0.0', capabilities: [],
    triggerRules: { keywords: [], excludedKeywords: [], regexPatterns: [], priority: 0, autoTrigger: true, requireConfirmation: false },
    permissions: { requiredToolIds: [], requiredMcpServerIds: [], allowedApiIds: [], allowedDomains: [], allowedDirectories: [], allowedRoles: [], requireApproval: false, allowAutoExecute: true },
    applicableAgentIds: [], timeout: 60, retryCount: 0, versions: [],
    invocationCount7d: p.invocationCount7d ?? 0,
    successCount7d: p.successCount7d ?? 0,
    failureCount7d: p.failureCount7d ?? 0,
    playbook: p.playbook
  }
}

describe('applyOutcome', () => {
  it('成功命中累加 hitTotal 与 hitSuccess', () => {
    const next = applyOutcome(pb({ hitTotal: 2, hitSuccess: 1 }), true, 12345)
    expect(next.hitTotal).toBe(3)
    expect(next.hitSuccess).toBe(2)
    expect(next.lastHitAt).toBe(12345)
  })
  it('失败命中只累加 hitTotal', () => {
    const next = applyOutcome(pb({ hitTotal: 2, hitSuccess: 1 }), false)
    expect(next.hitTotal).toBe(3)
    expect(next.hitSuccess).toBe(1)
  })
})

describe('shouldAutoDisable', () => {
  it('命中不足下限时不停用（样本太小）', () => {
    expect(shouldAutoDisable(pb({ hitTotal: 2, hitSuccess: 0 }))).toBe(false)
  })
  it('命中达标且成功率<50% 时停用', () => {
    expect(shouldAutoDisable(pb({ hitTotal: 4, hitSuccess: 1 }))).toBe(true)
  })
  it('命中达标但成功率>=50% 时不停用', () => {
    expect(shouldAutoDisable(pb({ hitTotal: 4, hitSuccess: 2 }))).toBe(false)
  })
  it('恰好达命中下限时按成功率判定', () => {
    expect(shouldAutoDisable(pb({ hitTotal: AUTO_DISABLE_MIN_HITS, hitSuccess: 0 }))).toBe(true)
  })
})

describe('computeFeedbackPatch', () => {
  it('无 playbook 返回 null', () => {
    expect(computeFeedbackPatch(skill({ playbook: undefined }), true)).toBeNull()
  })

  it('成功命中累加各计数', () => {
    const s = skill({ playbook: pb({ hitTotal: 1, hitSuccess: 1 }), invocationCount7d: 5, successCount7d: 4, failureCount7d: 1 })
    const fb = computeFeedbackPatch(s, true)!
    expect(fb.patch.invocationCount7d).toBe(6)
    expect(fb.patch.successCount7d).toBe(5)
    expect(fb.patch.failureCount7d).toBe(1)
    expect(fb.patch.playbook!.hitTotal).toBe(2)
    expect(fb.autoDisabled).toBe(false)
  })

  it('失败达阈值时给出自动停用补丁与原因', () => {
    const s = skill({ enabled: true, playbook: pb({ hitTotal: 3, hitSuccess: 1 }) })
    const fb = computeFeedbackPatch(s, false)!
    // 施加后 hitTotal=4, hitSuccess=1 → 成功率25%
    expect(fb.autoDisabled).toBe(true)
    expect(fb.patch.enabled).toBe(false)
    expect(fb.patch.status).toBe('disabled')
    expect(fb.disableReason).toContain('自动停用')
  })

  it('已停用技能不再触发自动停用补丁', () => {
    const s = skill({ enabled: false, playbook: pb({ hitTotal: 3, hitSuccess: 1 }) })
    const fb = computeFeedbackPatch(s, false)!
    expect(fb.autoDisabled).toBe(false)
    expect(fb.patch.enabled).toBeUndefined()
  })
})
