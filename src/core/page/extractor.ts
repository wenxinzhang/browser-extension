/**
 * 网页内容提取
 *
 * MV3 侧边栏无法直接访问页面 DOM，流程：
 * 1. 注入极简函数到活动标签，只取原始 HTML / URL / 标题 / 选中文本（字符串）
 * 2. 在侧边栏上下文用 DOMParser + Readability 解析出干净正文
 * 这样避免向页面注入第三方库导致的模块解析问题。
 */
import { Readability } from '@mozilla/readability'
import { getActiveTab, assertHostPermission } from '../browser/state'

/** 提取结果 */
export interface PageContent {
  /** 页面标题 */
  title: string
  /** 页面 URL */
  url: string
  /** 提取的正文纯文本 */
  text: string
  /** 用户选中的文本（无则空串） */
  selection: string
  /** 正文是否因超长被截断 */
  truncated: boolean
}

/** 注入页面读取的原始数据 */
interface RawPage {
  html: string
  url: string
  title: string
  selection: string
}

/** 正文字符数上限，超出截断以控制 token 预算 */
const MAX_TEXT_LENGTH = 12000

/** 选中文本字符数上限（用户可能全选超长页面） */
const MAX_SELECTION_LENGTH = 4000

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
 * 在页面上下文运行的取值函数（自包含，不引用外部作用域）
 * 返回原始 HTML 与元信息，解析交给侧边栏。
 */
function grabRawPage(): RawPage {
  return {
    html: document.documentElement.outerHTML,
    url: location.href,
    title: document.title,
    selection: window.getSelection()?.toString() ?? ''
  }
}

/**
 * 用 Readability 从原始 HTML 解析出干净正文，失败时回退到 body 文本
 * @param raw 注入取回的原始页面数据
 */
function parseContent(raw: RawPage): { title: string; text: string } {
  const doc = new DOMParser().parseFromString(raw.html, 'text/html')
  try {
    // Readability 会改动传入 doc，此处 doc 是独立解析出的，不影响真实页面
    const article = new Readability(doc).parse()
    if (article?.textContent && article.textContent.trim()) {
      return {
        title: article.title || raw.title,
        text: article.textContent.trim()
      }
    }
  } catch {
    // 解析异常时走回退
  }
  // 回退：取 body 纯文本
  const fallback = doc.body?.textContent?.trim() ?? ''
  return { title: raw.title, text: fallback }
}

/**
 * 提取当前活动网页的正文内容
 *
 * @returns 页面内容（标题/URL/正文/选中文本）
 * @throws 页面不可注入、无权限、提取为空等情况
 */
export async function extractActivePage(): Promise<PageContent> {
  const tab = await getActiveTab()
  const url = tab.url ?? ''

  if (!url) throw new Error('当前标签页无有效地址')
  if (BLOCKED_URL_PREFIXES.some((p) => url.startsWith(p))) {
    throw new Error('当前页面不支持读取（浏览器内部页或扩展页）')
  }

  await assertHostPermission(url)

  let raw: RawPage
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id! },
      func: grabRawPage
    })
    raw = result?.result as RawPage
  } catch (e) {
    throw new Error(`读取页面失败：${(e as Error)?.message ?? '注入脚本被阻止'}`)
  }
  if (!raw?.html) throw new Error('页面无可读取内容')

  const { title, text } = parseContent(raw)
  if (!text) throw new Error('未能从页面提取到正文内容')

  const truncated = text.length > MAX_TEXT_LENGTH
  const selection =
    raw.selection.length > MAX_SELECTION_LENGTH
      ? raw.selection.slice(0, MAX_SELECTION_LENGTH)
      : raw.selection
  return {
    title,
    url: raw.url,
    text: truncated ? text.slice(0, MAX_TEXT_LENGTH) : text,
    selection,
    truncated
  }
}
