/**
 * 输入历史 composable（shell 风格上下键翻阅）
 *
 * 记录用户已发送的输入，持久化到 localStorage，跨会话/重开侧边栏保留。
 * 列表为全局单例（只有一个输入框）；浏览指针与草稿也随之模块级维护。
 *
 * 导航模型：
 * - 未浏览态（index=null）：textarea 显示用户当前草稿。
 * - prev() 向更早翻，首次进入时先存草稿；next() 向更新翻，越过最新一条即恢复草稿。
 * - 用户一旦手动改动内容（Composer 的 @input），调用 resetNav() 退出浏览态。
 */
import { ref } from 'vue'

/** localStorage 键名 */
const STORAGE_KEY = 'ag_input_history'
/** 历史条数上限（超出丢弃最早的） */
const MAX_ITEMS = 100

/** 已发送输入列表（最早在前，最新在末尾） */
const history = ref<string[]>(loadHistory())
/** 当前浏览指针：null 表示未浏览（显示草稿），否则为 history 下标 */
const cursor = ref<number | null>(null)
/** 进入浏览态前暂存的草稿 */
const draft = ref('')

/** 从 localStorage 读取历史（解析失败/无值回退空数组） */
function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw) as unknown
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** 写回 localStorage（隐私模式等异常静默忽略） */
function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history.value))
  } catch {
    // 存储不可用时仅内存保留，不阻塞
  }
}

/**
 * 追加一条已发送输入。
 * 去重：移除历史中相同项后再置于末尾（保证唯一且最新）；超上限丢弃最早的。
 * 追加后重置浏览态。
 * @param text 已发送的输入原文
 */
function add(text: string): void {
  const value = text.trim()
  if (value) {
    const next = history.value.filter((h) => h !== value)
    next.push(value)
    if (next.length > MAX_ITEMS) next.splice(0, next.length - MAX_ITEMS)
    history.value = next
    persist()
  }
  resetNav()
}

/**
 * 向更早翻一条。
 * @param current textarea 当前内容（首次进入浏览态时作为草稿暂存）
 * @returns 应填入 textarea 的文本；null 表示无更早内容、不改动
 */
function prev(current: string): string | null {
  if (history.value.length === 0) return null
  if (cursor.value === null) {
    draft.value = current
    cursor.value = history.value.length - 1
    return history.value[cursor.value]
  }
  if (cursor.value > 0) {
    cursor.value -= 1
    return history.value[cursor.value]
  }
  return null // 已是最早一条
}

/**
 * 向更新翻一条；越过最新一条则恢复草稿并退出浏览态。
 * @returns 应填入 textarea 的文本；null 表示未处于浏览态、不改动
 */
function next(): string | null {
  if (cursor.value === null) return null
  if (cursor.value < history.value.length - 1) {
    cursor.value += 1
    return history.value[cursor.value]
  }
  // 已是最新历史，再向下恢复草稿
  cursor.value = null
  return draft.value
}

/** 退出浏览态（发送后或用户手动编辑时调用） */
function resetNav(): void {
  cursor.value = null
  draft.value = ''
}

/** 是否正处于历史浏览态 */
function isBrowsing(): boolean {
  return cursor.value !== null
}

/** 输入历史 composable */
export function useInputHistory() {
  return { history, add, prev, next, resetNav, isBrowsing }
}
