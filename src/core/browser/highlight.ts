/**
 * 操作元素标示
 *
 * 在执行点击/输入前，向页面注入一个短暂的轮廓标示，标出"正在操作的元素"，
 * 给用户可视反馈。纯视觉辅助，任何失败都静默（不影响动作本身）。
 */
import { getActiveTab, isBlockedUrl } from './state'

/** 标示持续时间（毫秒） */
const FLASH_MS = 900

/**
 * 在页面内为指定编号元素画一个短暂轮廓（自包含注入函数）
 * @param index 元素编号
 * @param ms 持续毫秒
 */
function flashElement(index: number, ms: number): void {
  const el = document.querySelector(`[data-ag-index="${index}"]`) as HTMLElement | null
  if (!el) return
  const rect = el.getBoundingClientRect()
  const box = document.createElement('div')
  box.style.position = 'fixed'
  box.style.left = `${rect.left - 2}px`
  box.style.top = `${rect.top - 2}px`
  box.style.width = `${rect.width + 4}px`
  box.style.height = `${rect.height + 4}px`
  box.style.border = '2px solid #2f6fed'
  box.style.borderRadius = '4px'
  box.style.background = 'rgba(47,111,237,0.12)'
  box.style.zIndex = '2147483647'
  box.style.pointerEvents = 'none'
  box.style.boxShadow = '0 0 0 2px rgba(47,111,237,0.25)'
  document.body.appendChild(box)
  window.setTimeout(() => box.remove(), ms)
}

/**
 * 标示当前页某编号元素（best-effort，静默失败）
 * @param index 元素编号
 */
export async function highlightElement(index: number): Promise<void> {
  try {
    const tab = await getActiveTab()
    const url = tab.url ?? ''
    if (isBlockedUrl(url)) return
    await chrome.scripting.executeScript({
      target: { tabId: tab.id! },
      func: flashElement,
      args: [index, FLASH_MS]
    })
  } catch {
    // 标示失败不影响动作执行，静默
  }
}
