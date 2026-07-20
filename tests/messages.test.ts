/**
 * 任务上下文消息管理单元测试
 *
 * 覆盖 formatBrowserState 的文本组装与 MessageManager 的头部保留 + 过程裁剪。
 * 纯逻辑，无 chrome/网络依赖。
 */
import { describe, it, expect } from 'vitest'
import { formatBrowserState, MessageManager } from '../src/core/agent/messages'
import type { BrowserState } from '../src/core/types'

/** 构造一个浏览器状态样例 */
function sampleState(elementCount: number): BrowserState {
  return {
    url: 'https://example.com/list',
    title: '列表页',
    tabs: [{ id: 1, url: 'https://example.com/list', title: '列表页', active: true }],
    elements: Array.from({ length: elementCount }, (_, i) => ({
      index: i,
      tag: 'a',
      text: `链接${i}`,
      type: 'link'
    }))
  }
}

describe('formatBrowserState', () => {
  it('包含 URL、标题与元素编号', () => {
    const text = formatBrowserState(sampleState(2))
    expect(text).toContain('https://example.com/list')
    expect(text).toContain('列表页')
    expect(text).toContain('[0]')
    expect(text).toContain('[1]')
  })

  it('无可交互元素时给出提示', () => {
    const text = formatBrowserState(sampleState(0))
    expect(text).toContain('未识别到可交互元素')
  })

  it('标注当前标签页', () => {
    const text = formatBrowserState(sampleState(1))
    expect(text).toContain('(当前)')
  })
})

describe('MessageManager', () => {
  it('头部（系统提示 + 任务目标）始终保留', () => {
    const mgr = new MessageManager('系统提示', '打开首页')
    const msgs = mgr.toMessages()
    expect(msgs[0].role).toBe('system')
    expect(msgs[0].content).toBe('系统提示')
    expect(msgs[1].role).toBe('user')
    expect(msgs[1].content).toContain('打开首页')
  })

  it('过程消息超预算时裁剪最早的，但头部不受影响', () => {
    const mgr = new MessageManager('sys', 'task')
    for (let i = 0; i < 100; i++) mgr.add('user', `步骤 ${i}`)
    const msgs = mgr.toMessages()
    // 头部 2 条恒在
    expect(msgs[0].content).toBe('sys')
    expect(msgs[1].content).toContain('task')
    // 最新一条过程消息保留
    expect(msgs[msgs.length - 1].content).toBe('步骤 99')
    // 最早的过程消息（步骤 0）已被裁剪
    expect(msgs.some((m) => m.content === '步骤 0')).toBe(false)
    // 总量受控（远小于 102）
    expect(msgs.length).toBeLessThan(40)
  })
})
