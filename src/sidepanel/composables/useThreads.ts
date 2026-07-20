/**
 * 会话线程管理 composable
 *
 * 封装会话列表的加载、新建、切换、删除，以及当前会话消息的读写。
 * 底层持久化走 IndexedDB（core/store/db.ts）。
 */
import { ref } from 'vue'
import type { Thread, Message } from '../../core/types'
import {
  listThreads,
  putThread,
  deleteThread as dbDeleteThread,
  listMessages,
  putMessage,
  deleteMessage
} from '../../core/store/db'
import { newId } from '../../core/util/id'

/** 会话列表（按更新时间倒序） */
const threads = ref<Thread[]>([])
/** 当前会话 ID */
const currentThreadId = ref<string | null>(null)
/** 当前会话的消息列表 */
const messages = ref<Message[]>([])

/** 记住"上次活动会话"的 storage key（用于重开侧边栏时恢复） */
const LAST_THREAD_KEY = 'ag_last_thread_id'

/**
 * 记住上次活动会话 ID（best-effort，失败静默，不影响主流程）
 * @param id 会话 ID；传 null 表示清除
 */
async function rememberLastThread(id: string | null): Promise<void> {
  try {
    if (id) await chrome.storage.local.set({ [LAST_THREAD_KEY]: id })
    else await chrome.storage.local.remove(LAST_THREAD_KEY)
  } catch {
    // 记忆上次会话失败不影响使用
  }
}

/** 读取上次活动会话 ID（异常或缺失返回 null） */
async function readLastThread(): Promise<string | null> {
  try {
    const r = await chrome.storage.local.get(LAST_THREAD_KEY)
    const v = r[LAST_THREAD_KEY]
    return typeof v === 'string' ? v : null
  } catch {
    return null
  }
}

/**
 * 加载全部会话列表；若尚未选中会话，则恢复上次活动会话（仍存在时）
 */
async function loadThreads(): Promise<void> {
  threads.value = await listThreads()
  // 已有选中会话（用户已操作）则不覆盖
  if (currentThreadId.value) return
  const lastId = await readLastThread()
  // await 期间用户可能已新建/切换会话，恢复前再查一次，避免覆盖用户操作
  if (currentThreadId.value) return
  if (lastId && threads.value.some((t) => t.id === lastId)) {
    await switchThread(lastId)
  }
}

/** 新建会话并切换为当前 */
async function createThread(): Promise<Thread> {
  const now = Date.now()
  const thread: Thread = { id: newId(), title: '新会话', createdAt: now, updatedAt: now }
  await putThread(thread)
  threads.value = [thread, ...threads.value]
  currentThreadId.value = thread.id
  messages.value = []
  void rememberLastThread(thread.id)
  return thread
}

/** 切换到指定会话并加载其消息 */
async function switchThread(id: string): Promise<void> {
  currentThreadId.value = id
  messages.value = await listMessages(id)
  void rememberLastThread(id)
}

/** 删除会话（若删的是当前会话，则清空当前选择） */
async function removeThread(id: string): Promise<void> {
  await dbDeleteThread(id)
  threads.value = threads.value.filter((t) => t.id !== id)
  if (currentThreadId.value === id) {
    currentThreadId.value = null
    messages.value = []
    void rememberLastThread(null)
  }
}

/**
 * 追加一条消息到指定会话（内存 + 持久化），并刷新会话更新时间
 *
 * 显式传入 threadId 而非读取 currentThreadId，避免生成期间用户切换会话导致写错目标。
 * 仅当该会话仍是当前查看的会话时才更新内存消息列表。
 * @param threadId 目标会话 ID
 * @param message 消息
 */
async function appendMessage(threadId: string, message: Message): Promise<void> {
  if (currentThreadId.value === threadId) {
    messages.value = [...messages.value, message]
  }
  await putMessage(threadId, message)
  await touchThread(threadId, message)
}

/**
 * 更新指定会话中一条已存在的消息（用于流式追加内容后落库）
 * @param threadId 目标会话 ID
 * @param message 消息（id 已存在）
 */
async function persistMessage(threadId: string, message: Message): Promise<void> {
  await putMessage(threadId, message)
}

/**
 * 刷新会话更新时间；首条用户消息用其内容作为会话标题
 * @param threadId 会话 ID
 * @param message 触发更新的消息
 */
async function touchThread(threadId: string, message: Message): Promise<void> {
  const thread = threads.value.find((t) => t.id === threadId)
  if (!thread) return
  const isFirstUserMsg = thread.title === '新会话' && message.role === 'user'
  const updated: Thread = {
    ...thread,
    title: isFirstUserMsg ? message.content.slice(0, 20) : thread.title,
    updatedAt: Date.now()
  }
  await putThread(updated)
  // 更新后置顶到列表首位
  threads.value = [updated, ...threads.value.filter((t) => t.id !== threadId)]
}

/**
 * 从指定消息（含）起截断当前会话：从内存与持久化中移除该消息及其后所有消息
 * @param messageId 起始消息 ID
 */
async function truncateFrom(messageId: string): Promise<void> {
  const idx = messages.value.findIndex((m) => m.id === messageId)
  if (idx < 0) return
  const removed = messages.value.slice(idx)
  messages.value = messages.value.slice(0, idx)
  await Promise.all(removed.map((m) => deleteMessage(m.id)))
}

/** 会话线程管理 composable */
export function useThreads() {
  return {
    threads,
    currentThreadId,
    messages,
    loadThreads,
    createThread,
    switchThread,
    removeThread,
    appendMessage,
    persistMessage,
    truncateFrom
  }
}
