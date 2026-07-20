/**
 * 意图分类器解析单测
 *
 * 覆盖 parseDecision 的正常/容错路径：合法 JSON、带前后噪声、非法 route、
 * confidence 越界钳制、非 JSON 输入。
 */
import { describe, it, expect } from 'vitest'
import { parseDecision } from './classify'

describe('parseDecision', () => {
  it('解析合法 JSON', () => {
    const r = parseDecision('{"route":"web","confidence":0.9,"reason":"最新信息"}')
    expect(r).toEqual({ route: 'web', confidence: 0.9, reason: '最新信息' })
  })

  it('容忍 JSON 前后的多余文字', () => {
    const r = parseDecision('好的，判定如下：{"route":"agent","confidence":0.8,"reason":"多步操作"} 完毕')
    expect(r?.route).toBe('agent')
    expect(r?.confidence).toBe(0.8)
  })

  it('非法 route 返回 null', () => {
    expect(parseDecision('{"route":"search","confidence":0.9}')).toBeNull()
  })

  it('confidence 越界被钳制到 0~1', () => {
    expect(parseDecision('{"route":"chat","confidence":1.5}')?.confidence).toBe(1)
    expect(parseDecision('{"route":"chat","confidence":-3}')?.confidence).toBe(0)
  })

  it('confidence 缺失回退为 0', () => {
    expect(parseDecision('{"route":"knowledge"}')?.confidence).toBe(0)
  })

  it('reason 缺失回退空串', () => {
    expect(parseDecision('{"route":"chat","confidence":0.7}')?.reason).toBe('')
  })

  it('非 JSON 输入返回 null', () => {
    expect(parseDecision('我认为应该走对话')).toBeNull()
    expect(parseDecision('')).toBeNull()
  })
})
