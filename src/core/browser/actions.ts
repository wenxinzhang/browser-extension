/**
 * 浏览器动作执行器
 *
 * 提供智能体可执行的白名单动作：点击、输入、滚动、导航、后退、开/切标签页、
 * 提取内容、等待、完成。页面内操作经 chrome.scripting 注入自包含函数按
 * data-ag-index 定位元素；标签页级操作走 chrome.tabs。敏感输入框拒绝自动填写。
 */
import { getActiveTab, assertHostPermission, isBlockedUrl } from './state'
import { extractActivePage } from '../page/extractor'
import { highlightElement } from './highlight'

/** 单个动作的执行结果 */
export interface ActionOutcome {
  /** 回灌模型的结果文本 */
  content: string
  /** 是否错误 */
  isError?: boolean
  /** 是否为终止动作（done） */
  done?: boolean
}

/** 滚动方向 */
export type ScrollDir = 'up' | 'down'

/** 等待时长上限（毫秒），防止模型请求超长等待卡死循环 */
const MAX_WAIT_MS = 10000

/**
 * 校验导航目标 URL：仅允许 http/https，且非浏览器内部/扩展页
 *
 * 防止模型被间接注入诱导导航到 javascript:/data:/file: 等危险 scheme
 * （P6 白名单原则：绝不借导航执行任意脚本）。
 * @param url 目标 URL
 * @returns 错误提示；合法时返回 null
 */
function validateNavUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return `无效的网址：${url}`
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `已拒绝导航到非 http(s) 地址（${parsed.protocol}），仅允许打开网页`
  }
  // 用归一化后的 href 校验黑名单，避免大小写/默认端口/userinfo 变体绕过
  if (isBlockedUrl(parsed.href)) {
    return '已拒绝导航到浏览器内部页或扩展页'
  }
  return null
}

/**
 * 在页面内按编号点击元素（自包含注入函数）
 * @param index 元素编号
 */
function clickByIndex(index: number): { ok: boolean; msg: string } {
  const el = document.querySelector(`[data-ag-index="${index}"]`) as HTMLElement | null
  if (!el) return { ok: false, msg: `未找到编号 [${index}] 的元素（页面可能已变化）` }
  el.scrollIntoView({ block: 'center' })
  el.click()
  return { ok: true, msg: `已点击编号 [${index}] 的元素` }
}

/**
 * 在页面内按编号向输入元素填写文本（自包含注入函数）
 * 敏感类型（密码等）拒绝填写。可选在填写后回车提交（用于搜索框等）。
 * @param index 元素编号
 * @param text 待填写文本
 * @param submit 填写后是否回车提交
 */
function inputByIndex(index: number, text: string, submit: boolean): { ok: boolean; msg: string } {
  const el = document.querySelector(`[data-ag-index="${index}"]`) as HTMLElement | null
  if (!el) return { ok: false, msg: `未找到编号 [${index}] 的元素（页面可能已变化）` }
  const input = el as HTMLInputElement
  const type = (input.getAttribute('type') || '').toLowerCase()
  // 综合多个属性判定敏感字段：type=password 直接拒绝；其余在 name/id/autocomplete/
  // aria-label 中命中敏感关键词也拒绝（防仅靠 type/name 时的漏网，如 autocomplete="cc-number"）
  const attrs = ['name', 'id', 'autocomplete', 'aria-label']
    .map((a) => (input.getAttribute(a) || '').toLowerCase())
    .join(' ')
  const keywords = [
    'password', 'passwd', 'current-password', 'new-password',
    'creditcard', 'credit-card', 'cc-number', 'cardnumber', 'cvv', 'cvc', 'ccv',
    'otp', 'one-time', 'ssn', 'social-security'
  ]
  const isSensitive = type === 'password' || keywords.some((k) => attrs.includes(k))
  if (isSensitive) return { ok: false, msg: '该输入框为敏感字段（如密码/支付信息），已拒绝自动填写' }

  el.scrollIntoView({ block: 'center' })
  input.focus()
  if (input.isContentEditable) {
    input.textContent = text
  } else {
    // 用原型链上的原生 value setter 写入，绕过 React/Vue 对 value 属性的劫持：
    // 框架会覆写实例上的 value setter 并用内部 _valueTracker 跟踪值，直接 `input.value=`
    // 不会被感知，受控组件下一次渲染会把值重置回 state，导致文本"填了又消失"。
    // 走原生 setter + input 事件，框架 tracker 才能识别为真实变更并触发 onChange。
    const proto =
      input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (setter) setter.call(input, text)
    else input.value = text
  }
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))

  if (submit) {
    // 派发 Enter 键盘事件（覆盖监听键盘提交的站点，如 React 搜索框）；
    // 合成键盘事件不会触发浏览器对表单的默认提交，故再用 requestSubmit 兜底原生表单。
    // 二者自平衡：JS 站点由键盘事件驱动、其 onSubmit 通常 preventDefault，不会重复导航；
    // 原生表单站点则由 requestSubmit 完成真正的 GET 提交。
    for (const kind of ['keydown', 'keypress', 'keyup']) {
      input.dispatchEvent(new KeyboardEvent(kind, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
    }
    const form = input.closest('form')
    if (form && typeof form.requestSubmit === 'function') {
      try {
        form.requestSubmit()
      } catch {
        // 表单不可提交（无 action/被禁用等）时忽略，键盘事件已尽力
      }
    }
  }
  return {
    ok: true,
    msg: submit ? `已在编号 [${index}] 的输入框填写文本并提交` : `已在编号 [${index}] 的输入框填写文本`
  }
}

/**
 * 在页面内滚动（自包含注入函数）
 * @param dir 方向
 */
function scrollPage(dir: ScrollDir): { ok: boolean; msg: string } {
  const delta = dir === 'down' ? window.innerHeight * 0.8 : -window.innerHeight * 0.8
  window.scrollBy({ top: delta, behavior: 'smooth' })
  return { ok: true, msg: `已向${dir === 'down' ? '下' : '上'}滚动页面` }
}

/**
 * 在当前活动标签页注入执行一个函数并取回结果
 * @param func 自包含注入函数
 * @param args 传入参数
 */
async function runInPage<A extends unknown[], R>(
  func: (...args: A) => R,
  args: A
): Promise<R> {
  const tab = await getActiveTab()
  const url = tab.url ?? ''
  if (isBlockedUrl(url)) throw new Error('当前页面不支持操作（浏览器内部页或扩展页）')
  await assertHostPermission(url)
  const [res] = await chrome.scripting.executeScript({
    target: { tabId: tab.id! },
    func: func as (...a: unknown[]) => unknown,
    args
  })
  return res?.result as R
}

/** 点击编号元素 */
export async function click(index: number): Promise<ActionOutcome> {
  await highlightElement(index)
  const r = await runInPage(clickByIndex, [index])
  return { content: r.msg, isError: !r.ok }
}

/**
 * 向编号输入元素填写文本
 * @param index 输入框编号
 * @param text 待填写文本
 * @param submit 填写后是否回车提交（用于搜索框等）
 */
export async function inputText(index: number, text: string, submit = false): Promise<ActionOutcome> {
  await highlightElement(index)
  const r = await runInPage(inputByIndex, [index, text, submit])
  return { content: r.msg, isError: !r.ok }
}

/** 滚动页面 */
export async function scroll(dir: ScrollDir): Promise<ActionOutcome> {
  const r = await runInPage(scrollPage, [dir])
  return { content: r.msg, isError: !r.ok }
}

/** 导航当前标签页到指定 URL */
export async function navigate(url: string): Promise<ActionOutcome> {
  const err = validateNavUrl(url)
  if (err) return { content: err, isError: true }
  const tab = await getActiveTab()
  await chrome.tabs.update(tab.id!, { url })
  return { content: `已导航至 ${url}` }
}

/** 当前标签页后退 */
export async function goBack(): Promise<ActionOutcome> {
  const tab = await getActiveTab()
  await chrome.tabs.goBack(tab.id!)
  return { content: '已返回上一页' }
}

/** 新开标签页打开 URL */
export async function openTab(url: string): Promise<ActionOutcome> {
  const err = validateNavUrl(url)
  if (err) return { content: err, isError: true }
  const tab = await chrome.tabs.create({ url, active: true })
  return { content: `已在新标签页打开 ${url}（标签页 ${tab.id}）` }
}

/** 切换到指定标签页 */
export async function switchTab(tabId: number): Promise<ActionOutcome> {
  await chrome.tabs.update(tabId, { active: true })
  return { content: `已切换到标签页 ${tabId}` }
}

/**
 * 从当前页提取正文内容（复用 extractor），供智能体收集信息
 * @param goal 提取目标（仅用于结果说明）
 */
export async function extractContent(goal: string): Promise<ActionOutcome> {
  const page = await extractActivePage()
  const head = goal ? `（提取目标：${goal}）\n` : ''
  return {
    content: `${head}标题：${page.title}\n网址：${page.url}\n正文${page.truncated ? '（已截断）' : ''}：\n${page.text}`
  }
}

/**
 * 等待指定时长（受上限约束）
 * @param ms 毫秒
 */
export async function wait(ms: number): Promise<ActionOutcome> {
  const clamped = Math.max(0, Math.min(ms, MAX_WAIT_MS))
  await new Promise((r) => setTimeout(r, clamped))
  return { content: `已等待 ${clamped} 毫秒` }
}

/**
 * 标记任务完成（终止动作）
 * @param result 任务最终结果文本
 */
export function done(result: string): ActionOutcome {
  return { content: result, done: true }
}

