/**
 * 浏览器状态快照
 *
 * 组装供智能体决策的当前浏览器状态：活动标签页 URL/标题、打开的标签页列表、
 * 当前页可交互元素表。复用 extractor 的不可注入页判定与 host 权限申请逻辑。
 */
import type { BrowserState, InteractiveElement, TabInfo } from '../types'
import { grabInteractiveElements, DOM_GRAB_ARGS } from './domTree'
import { formatBrowserState } from '../agent/messages'

/** 不可注入的页面协议（浏览器内部页、扩展页、商店页） */
const BLOCKED_URL_PREFIXES = [
  'chrome://',
  'chrome-untrusted://',
  'chrome-extension://',
  'moz-extension://',
  'devtools://',
  'edge://',
  'about:',
  'view-source:',
  'https://chrome.google.com/webstore',
  'https://chromewebstore.google.com',
  'https://microsoftedge.microsoft.com/addons'
]

/**
 * 判断 URL 是否为不可注入的浏览器内部/扩展页
 * @param url 目标 URL
 */
export function isBlockedUrl(url: string): boolean {
  return !url || BLOCKED_URL_PREFIXES.some((p) => url.startsWith(p))
}

/**
 * 获取当前活动标签
 * @throws 无可用标签时
 */
export async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) throw new Error('未找到活动标签页')
  return tab
}

/** 缺少 host 权限时的统一提示（引导用户在有手势的入口重新授权） */
export const NO_HOST_PERMISSION_MSG =
  '尚未获得访问该网页的权限。请点击输入框上方的「读取本页 / 总结本页」按钮，或重新发送消息，并在弹出的授权框中点击「允许」。'

/**
 * 断言已拥有目标 URL 源的 host 权限（只检查，绝不申请）
 *
 * 供对话/任务循环内的注入调用使用：Chrome 只允许在用户手势内申请权限，
 * 而循环里手势已过期，此处若申请必然抛「must be called during a user gesture」。
 * 权限的申请统一放在用户手势入口（发送/附加页面），见 requestActivePagePermission。
 *
 * @param url 目标页 URL
 * @throws 未授权时抛出可操作的提示
 */
export async function assertHostPermission(url: string): Promise<void> {
  const origin = `${new URL(url).origin}/*`
  const has = await chrome.permissions.contains({ origins: [origin] })
  if (!has) throw new Error(NO_HOST_PERMISSION_MSG)
}

/**
 * 在用户手势内为「当前活动标签页」的源申请 host 权限（尽力而为）
 *
 * 必须由真实用户手势（点击发送/技能/附加按钮）同步触发链路调用，
 * 以命中 Chrome 的瞬时激活窗口（约 5 秒）。已授权或页面不可注入时直接跳过。
 *
 * @returns 已拥有或成功获得权限返回 true；被拒绝或不适用返回 false（调用方不应因此中断）
 */
export async function requestActivePagePermission(): Promise<boolean> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const url = tab?.url ?? ''
    if (!url || isBlockedUrl(url)) return false
    const origin = `${new URL(url).origin}/*`
    if (await chrome.permissions.contains({ origins: [origin] })) return true
    return await chrome.permissions.request({ origins: [origin] })
  } catch {
    // 查询/申请异常（无手势、无活动页等）不阻断主流程
    return false
  }
}

/** 列出当前窗口打开的标签页（精简信息） */
async function listTabs(): Promise<TabInfo[]> {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  return tabs
    .filter((t) => t.id !== undefined)
    .map((t) => ({
      id: t.id as number,
      url: t.url ?? '',
      title: t.title ?? '',
      active: Boolean(t.active)
    }))
}

/**
 * 抓取指定标签页的可交互元素表（注入 domTree 抓取函数）
 * @param tabId 目标标签页 ID
 */
async function grabElements(tabId: number): Promise<InteractiveElement[]> {
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: grabInteractiveElements,
      args: DOM_GRAB_ARGS
    })
    return (res?.result as InteractiveElement[]) ?? []
  } catch {
    // 抓取失败（CSP/注入被阻）返回空表，交由上层决策
    return []
  }
}

/**
 * 获取当前浏览器状态快照
 *
 * @returns 浏览器状态（URL/标题/标签页/可交互元素）
 * @throws 活动页不可注入或缺少授权时
 */
export async function getBrowserState(): Promise<BrowserState> {
  const tab = await getActiveTab()
  const url = tab.url ?? ''
  if (isBlockedUrl(url)) {
    throw new Error('当前页面不支持操作（浏览器内部页或扩展页）')
  }
  await assertHostPermission(url)
  const [tabs, elements] = await Promise.all([listTabs(), grabElements(tab.id!)])
  return { url, title: tab.title ?? '', tabs, elements }
}

/**
 * 获取当前浏览器状态的可读文本（供规划参考）；任何异常都返回提示文本，不抛出
 */
export async function formatBrowserStateSafe(): Promise<string> {
  try {
    const state = await getBrowserState()
    return formatBrowserState(state)
  } catch (e) {
    return `（暂时无法读取页面状态：${(e as Error)?.message ?? '未知错误'}）`
  }
}
