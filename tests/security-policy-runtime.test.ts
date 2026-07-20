/**
 * 多策略运行时收紧 + toolGate 叠加单测。
 * 验证 additive-only：策略只增审批/确认要求，绝不放松基线判定。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { __setEscalationForTest, toolEscalation } from '../src/core/security/policyRuntime'
import { __setGateForTest, gateDecision } from '../src/core/tools/toolGate'

describe('toolEscalation', () => {
  beforeEach(() => __setEscalationForTest({}))

  it('无命中返回空收紧', () => {
    expect(toolEscalation('read_file')).toEqual({
      needsApproval: false,
      needsConfirmation: false,
      entries: []
    })
  })

  it('命中返回注入的收紧', () => {
    __setEscalationForTest({
      run_command: { needsApproval: true, needsConfirmation: true, entries: [{ policyId: 'p1', action: 'approve' }] }
    })
    expect(toolEscalation('run_command').needsApproval).toBe(true)
  })
})

describe('gateDecision 叠加策略收紧（additive-only）', () => {
  beforeEach(() => {
    __setEscalationForTest({})
    __setGateForTest([])
  })

  it('基线不需审批 + 策略要求审批 ⇒ 需审批', () => {
    // 低风险工具、宽松策略：基线本不需审批
    __setGateForTest([{ name: 'safe_tool', riskLevel: 'L0' }], { autoApproveMaxRisk: 'L3', requireConfirmFrom: 'L4' })
    expect(gateDecision('safe_tool').needsApproval).toBe(false)
    // 注入策略收紧
    __setEscalationForTest({
      safe_tool: { needsApproval: true, needsConfirmation: true, entries: [{ policyId: 'p1', action: 'approve' }] }
    })
    const d = gateDecision('safe_tool')
    expect(d.needsApproval).toBe(true)
    expect(d.needsConfirmation).toBe(true)
  })

  it('基线已需审批 + 策略无收紧 ⇒ 仍需审批（不放松）', () => {
    __setGateForTest([{ name: 'risky', riskLevel: 'L5' }], { autoApproveMaxRisk: 'L2' })
    __setEscalationForTest({}) // 策略无收紧
    expect(gateDecision('risky').needsApproval).toBe(true)
  })

  it('策略只 confirm 不 approve ⇒ 仅需确认', () => {
    __setGateForTest([{ name: 'mid', riskLevel: 'L0' }], { autoApproveMaxRisk: 'L3', requireConfirmFrom: 'L4' })
    __setEscalationForTest({
      mid: { needsApproval: false, needsConfirmation: true, entries: [{ policyId: 'p2', action: 'confirm' }] }
    })
    const d = gateDecision('mid')
    expect(d.needsApproval).toBe(false)
    expect(d.needsConfirmation).toBe(true)
  })
})
