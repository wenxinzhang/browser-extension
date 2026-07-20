/**
 * 入库去响应式化单元测试
 *
 * 覆盖 toPlain：把含不可克隆内容（函数）或代理特征的对象转为可结构化克隆的纯数据，
 * 保证写入 IndexedDB 时不再抛 DataCloneError。以 structuredClone 作为"可入库"判据。
 */
import { describe, it, expect } from 'vitest'
import { reactive } from 'vue'
import { toPlain } from '../src/core/store/db'

describe('toPlain', () => {
  it('精确复现原始缺陷：Vue reactive Proxy 直接入库会抛 DataCloneError，经 toPlain 后可克隆', () => {
    // 还原真实场景：步骤对象来自响应式数组，嵌套 action 也是惰性 Proxy
    const step = reactive({
      id: 's1',
      agent: 'navigator',
      thinking: '点击登录',
      action: { name: 'click', params: { index: 3 } },
      status: 'success',
      createdAt: 1
    })
    // 直接克隆响应式对象 → DataCloneError（IndexedDB put 的失败原因）
    expect(() => structuredClone(step)).toThrow()
    // 经 toPlain 去响应式化后可安全克隆（等价于可入库），且数据无损
    const clean = toPlain(step)
    expect(() => structuredClone(clean)).not.toThrow()
    expect(clean.action).toEqual({ name: 'click', params: { index: 3 } })
  })

  it('剥离函数等不可克隆字段后可被 structuredClone', () => {
    const dirty = {
      id: 'x',
      content: '正文',
      // 函数不可结构化克隆——正是 DataCloneError 的诱因之一
      handler: () => 1,
      card: { kind: 'generic', title: '页面选中文本', url: 'https://a.com' }
    }
    // 原对象直接克隆会抛错
    expect(() => structuredClone(dirty)).toThrow()

    const clean = toPlain(dirty)
    // 转换后可安全克隆（等价于可入库）
    expect(() => structuredClone(clean)).not.toThrow()
    // 纯数据字段完整保留
    expect(clean.id).toBe('x')
    expect(clean.content).toBe('正文')
    expect(clean.card).toEqual({ kind: 'generic', title: '页面选中文本', url: 'https://a.com' })
    // 函数字段被丢弃
    expect('handler' in clean).toBe(false)
  })

  it('深拷贝：返回值与源对象不共享嵌套引用', () => {
    const src = { a: { b: 1 }, list: [{ n: 1 }] }
    const out = toPlain(src)
    expect(out).toEqual(src)
    expect(out.a).not.toBe(src.a)
    expect(out.list[0]).not.toBe(src.list[0])
  })

  it('嵌套数组与可选字段保持结构', () => {
    const step = {
      id: 's1',
      agent: 'navigator',
      thinking: '点击登录',
      action: { name: 'click', params: { index: 3 } },
      status: 'success',
      createdAt: 123
    }
    expect(toPlain(step)).toEqual(step)
  })
})
