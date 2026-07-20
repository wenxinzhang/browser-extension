/**
 * 危险动作判定单元测试
 *
 * 覆盖 isDangerousAction：点击恒危险；导航/开标签页仅命中敏感关键词时危险；
 * 其余动作不危险。纯函数，无 chrome/网络依赖。
 */
import { describe, it, expect } from 'vitest'
import { isDangerousAction } from '../src/core/browser/tools'

describe('isDangerousAction', () => {
  it('点击动作恒为危险', () => {
    expect(isDangerousAction({ name: 'click', params: { index: 1 } })).toBe(true)
  })

  it('普通导航不危险', () => {
    expect(isDangerousAction({ name: 'navigate', params: { url: 'https://example.com/docs' } })).toBe(false)
  })

  it('导航到支付/下单/删除类 URL 危险', () => {
    expect(isDangerousAction({ name: 'navigate', params: { url: 'https://shop.com/checkout' } })).toBe(true)
    expect(isDangerousAction({ name: 'open_tab', params: { url: 'https://a.com/account/delete' } })).toBe(true)
  })

  it('URL 关键词大小写不敏感', () => {
    expect(isDangerousAction({ name: 'navigate', params: { url: 'https://x.com/PAYMENT' } })).toBe(true)
  })

  it('提取/滚动/等待等只读动作不危险', () => {
    expect(isDangerousAction({ name: 'extract_content', params: {} })).toBe(false)
    expect(isDangerousAction({ name: 'scroll', params: { direction: 'down' } })).toBe(false)
    expect(isDangerousAction({ name: 'wait', params: { ms: 500 } })).toBe(false)
  })

  it('导航但 url 缺失时不危险（容错）', () => {
    expect(isDangerousAction({ name: 'navigate', params: {} })).toBe(false)
  })
})
