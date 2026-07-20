/**
 * 可交互元素识别
 *
 * 侧边栏无法直接访问页面 DOM，通过 chrome.scripting 注入自包含函数遍历 DOM，
 * 收集可点击/可输入的可见元素并编号，返回精简元素表（而非整页 HTML，控 token）。
 * 编号仅在单次抓取内有效：每步执行前重新抓取，避免页面变化导致索引错位。
 */
import type { InteractiveElement } from '../types'

/** 元素文本截断上限，控制回灌给模型的体量 */
const MAX_ELEMENT_TEXT = 120

/** 单页返回的可交互元素数量上限，防止超长页面淹没上下文 */
const MAX_ELEMENTS = 200

/**
 * 在页面上下文运行的抓取函数（自包含，不引用外部作用域）
 *
 * 返回带编号的可交互元素表。为让执行阶段能按编号定位，抓取时给每个入选元素
 * 打上 data-ag-index 标记属性，执行动作时据此查找。
 * @param maxText 文本截断长度
 * @param maxCount 元素数量上限
 */
function grabInteractiveElements(maxText: number, maxCount: number): InteractiveElement[] {
  /** 判断元素是否可见（有尺寸、未被隐藏） */
  function isVisible(el: Element): boolean {
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    const style = window.getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') return false
    if (style.opacity === '0') return false
    return true
  }

  /** 推断元素的交互类型 */
  function inferType(el: Element): string {
    const tag = el.tagName.toLowerCase()
    if (tag === 'a') return 'link'
    if (tag === 'button') return 'button'
    if (tag === 'select') return 'select'
    if (tag === 'textarea') return 'text'
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase()
      return t
    }
    const role = el.getAttribute('role')
    if (role) return role
    return 'clickable'
  }

  /** 取元素的可见文本或可访问名（截断） */
  function elementText(el: Element): string {
    const aria = el.getAttribute('aria-label')
    const input = el as HTMLInputElement
    const raw =
      aria ||
      (el as HTMLElement).innerText ||
      el.getAttribute('placeholder') ||
      el.getAttribute('value') ||
      input.value ||
      el.getAttribute('title') ||
      el.getAttribute('name') ||
      ''
    return raw.trim().replace(/\s+/g, ' ').slice(0, maxText)
  }

  const selector =
    'a[href], button, input:not([type=hidden]), textarea, select, ' +
    '[role=button], [role=link], [role=checkbox], [role=tab], [role=menuitem], [onclick], [contenteditable=true]'
  const nodes = Array.from(document.querySelectorAll(selector))
  const result: InteractiveElement[] = []
  let index = 0

  for (const el of nodes) {
    if (index >= maxCount) break
    // 清理上一轮遗留的标记
    if (!isVisible(el)) {
      el.removeAttribute('data-ag-index')
      continue
    }
    const disabled = (el as HTMLInputElement).disabled
    if (disabled) continue
    el.setAttribute('data-ag-index', String(index))
    result.push({ index, tag: el.tagName.toLowerCase(), text: elementText(el), type: inferType(el) })
    index++
  }
  return result
}

/** grabInteractiveElements 的参数常量导出，供注入调用与测试共用 */
export const DOM_GRAB_ARGS: [number, number] = [MAX_ELEMENT_TEXT, MAX_ELEMENTS]

/** 注入函数引用导出，供 state.ts 组装 executeScript 调用 */
export { grabInteractiveElements }
