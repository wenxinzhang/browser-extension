/**
 * 规则条件字段/运算符元数据单测（editor/conditionMeta.ts）
 */
import { describe, it, expect } from 'vitest'
import {
  CONDITION_FIELDS,
  OPERATORS_BY_TYPE,
  LOGIC_OPTIONS,
  fieldOf
} from '../src/options/settings/security/editor/conditionMeta'

describe('fieldOf', () => {
  it('命中返回字段定义', () => {
    const f = fieldOf('tool.riskLevel')
    expect(f?.label).toBe('工具风险等级')
    expect(f?.valueType).toBe('risk')
    expect(f?.runtimeEnforced).toBe(true)
  })
  it('未命中返回 undefined', () => {
    expect(fieldOf('not.exist')).toBeUndefined()
  })
})

describe('CONDITION_FIELDS', () => {
  it('每个字段的 valueType 都在 OPERATORS_BY_TYPE 中有非空运算符集', () => {
    for (const f of CONDITION_FIELDS) {
      const ops = OPERATORS_BY_TYPE[f.valueType]
      expect(ops, `${f.value} 缺运算符`).toBeDefined()
      expect(ops.length).toBeGreaterThan(0)
    }
  })
  it('工具风险/命令/目录/域名 标记为已接运行时', () => {
    const enforced = CONDITION_FIELDS.filter((f) => f.runtimeEnforced).map((f) => f.value)
    expect(enforced).toContain('tool.riskLevel')
    expect(enforced).toContain('tool.command')
    expect(enforced).toContain('resource.directory')
    expect(enforced).toContain('resource.domain')
  })
  it('字段 value 唯一', () => {
    const values = CONDITION_FIELDS.map((f) => f.value)
    expect(new Set(values).size).toBe(values.length)
  })
})

describe('OPERATORS_BY_TYPE', () => {
  it('四种值类型均有运算符', () => {
    expect(OPERATORS_BY_TYPE.risk.length).toBeGreaterThan(0)
    expect(OPERATORS_BY_TYPE.text.length).toBeGreaterThan(0)
    expect(OPERATORS_BY_TYPE.number.length).toBeGreaterThan(0)
    expect(OPERATORS_BY_TYPE.time.length).toBeGreaterThan(0)
  })
})

describe('LOGIC_OPTIONS', () => {
  it('含 AND/OR/NOT', () => {
    expect(LOGIC_OPTIONS.map((l) => l.value)).toEqual(['AND', 'OR', 'NOT'])
  })
})
