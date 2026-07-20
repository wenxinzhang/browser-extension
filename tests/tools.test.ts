/**
 * 危险动作判定单元测试
 *
 * 覆盖 isDangerousAction：按被操作元素语义判定——
 * 点击文本框/复选等只聚焦选择的元素安全，点击文本命中支付/删除类关键词的按钮/链接危险，
 * 无法定位被点元素时保守判危险；input_text 仅提交且目标表单危险时才危险；
 * 导航/开标签页仅命中敏感 URL 关键词时危险；其余只读动作不危险。纯函数，无 chrome/网络依赖。
 */
import { describe, it, expect } from 'vitest'
import { isDangerousAction } from '../src/core/browser/tools'
import type { InteractiveElement } from '../src/core/types'

/** 构造可交互元素的便捷函数 */
function el(partial: Partial<InteractiveElement>): InteractiveElement {
  return { index: 1, tag: 'div', text: '', type: 'clickable', ...partial }
}

describe('isDangerousAction', () => {
  describe('click', () => {
    it('点击文本输入框安全（仅聚焦，无副作用）', () => {
      const target = el({ type: 'text', tag: 'input', text: '搜索' })
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, target)).toBe(false)
    })

    it('点击搜索框安全', () => {
      const target = el({ type: 'search', tag: 'input', text: '' })
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, target)).toBe(false)
    })

    it('点击复选框/下拉/标签页安全', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'checkbox' }))).toBe(false)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'select' }))).toBe(false)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'tab' }))).toBe(false)
    })

    it('点击普通按钮/链接（无危险关键词）安全，如"百度一下"', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '百度一下' }))).toBe(false)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'link', text: '下一页' }))).toBe(false)
    })

    it('点击文本命中支付/下单/删除类关键词的按钮危险', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '立即购买' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '确认支付' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '删除订单' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'link', text: '注销账户' }))).toBe(true)
    })

    it('关键词大小写不敏感', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: 'Checkout' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: 'DELETE' }))).toBe(true)
    })

    it('常见下单/购买措辞命中（订单/Buy Now）', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '提交订单' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '确认订单' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: 'Buy Now' }))).toBe(true)
    })

    it('英文结账/支付短语与确认收货命中（低误伤短语）', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: 'Place Order' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: 'Pay Now' }))).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'button', text: '确认收货' }))).toBe(true)
    })

    it('短语策略不误伤相近无害词（reorder/paypal）', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'link', text: 'Reorder' }))).toBe(false)
      expect(isDangerousAction({ name: 'click', params: { index: 1 } }, el({ type: 'link', text: 'PayPal 帮助' }))).toBe(false)
    })

    it('无法定位被点元素时保守判危险', () => {
      expect(isDangerousAction({ name: 'click', params: { index: 99 } }, null)).toBe(true)
      expect(isDangerousAction({ name: 'click', params: { index: 99 } })).toBe(true)
    })
  })

  describe('input_text', () => {
    it('纯填写（不提交）恒安全', () => {
      const target = el({ type: 'search', text: '' })
      expect(isDangerousAction({ name: 'input_text', params: { index: 1, text: '天气' } }, target)).toBe(false)
    })

    it('填写并提交搜索框安全', () => {
      const target = el({ type: 'search', text: '搜索' })
      expect(isDangerousAction({ name: 'input_text', params: { index: 1, text: '天气', submit: true } }, target)).toBe(false)
    })

    it('填写并提交文本命中危险关键词的表单元素危险', () => {
      const target = el({ type: 'text', text: '转账金额' })
      expect(isDangerousAction({ name: 'input_text', params: { index: 1, text: '100', submit: true } }, target)).toBe(true)
    })

    it('提交但无法定位目标元素时保守判危险', () => {
      expect(isDangerousAction({ name: 'input_text', params: { index: 1, text: 'x', submit: true } }, null)).toBe(true)
    })

    it('非规范真值 submit 同样按提交判定（与执行侧 Boolean 口径对齐）', () => {
      const target = el({ type: 'text', text: '转账' })
      expect(isDangerousAction({ name: 'input_text', params: { index: 1, text: '1', submit: 'true' } }, target)).toBe(true)
    })
  })

  describe('navigate / open_tab', () => {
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

    it('导航但 url 缺失时不危险（容错）', () => {
      expect(isDangerousAction({ name: 'navigate', params: {} })).toBe(false)
    })
  })

  it('提取/滚动/等待等只读动作不危险', () => {
    expect(isDangerousAction({ name: 'extract_content', params: {} })).toBe(false)
    expect(isDangerousAction({ name: 'scroll', params: { direction: 'down' } })).toBe(false)
    expect(isDangerousAction({ name: 'wait', params: { ms: 500 } })).toBe(false)
  })
})
