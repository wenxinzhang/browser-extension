/**
 * 策略编辑草稿工厂单测（editor/policyDraft.ts）
 */
import { describe, it, expect } from 'vitest'
import {
  emptyScope,
  defaultApproval,
  blankDraft,
  cloneDraft
} from '../src/options/settings/security/editor/policyDraft'
import type { SecurityPolicyRule } from '../src/core/types'

describe('emptyScope', () => {
  it('所有域为空数组', () => {
    const s = emptyScope()
    const keys = Object.keys(s) as (keyof typeof s)[]
    expect(keys.length).toBe(12)
    for (const k of keys) expect(s[k]).toEqual([])
  })
})

describe('defaultApproval', () => {
  it('不需审批且审批人为空', () => {
    expect(defaultApproval()).toEqual({ required: false, approverRoleIds: [], approverUserIds: [] })
  })
})

describe('blankDraft', () => {
  it('预选传入分类，id 为空串（新建哨兵）', () => {
    const d = blankDraft('data_protection')
    expect(d.category).toBe('data_protection')
    expect(d.id).toBe('')
    expect(d.enabled).toBe(false)
    expect(d.status).toBe('disabled')
    expect(d.priority).toBe(1)
  })
  it('满足本地必填校验前置（有默认风险/动作/版本）', () => {
    const d = blankDraft('access_control')
    expect(d.riskLevel).toBe('L2')
    expect(d.action).toBe('allow')
    expect(d.version).toBe('v1')
    expect(d.scope).toEqual(emptyScope())
    expect(d.conditions).toEqual([])
  })
})

describe('cloneDraft', () => {
  const base: SecurityPolicyRule = {
    id: 'p1',
    name: '策略',
    code: 'code',
    description: '',
    category: 'access_control',
    type: '访问控制',
    status: 'enabled',
    enabled: true,
    riskLevel: 'L3',
    priority: 2,
    scope: { ...emptyScope(), toolIds: ['t1', 't2'] },
    conditions: [{ id: 'c1', field: 'f', operator: 'eq', value: 1 }],
    action: 'deny',
    approval: defaultApproval(),
    version: 'v3',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z'
  }

  it('深拷贝：修改副本不影响原对象', () => {
    const c = cloneDraft(base)
    c.scope.toolIds.push('t3')
    c.conditions[0].value = 999
    expect(base.scope.toolIds).toEqual(['t1', 't2'])
    expect(base.conditions[0].value).toBe(1)
  })

  it('保留全部可序列化字段', () => {
    const c = cloneDraft(base)
    expect(c).toEqual(base)
    expect(c).not.toBe(base)
    expect(c.scope).not.toBe(base.scope)
  })
})
