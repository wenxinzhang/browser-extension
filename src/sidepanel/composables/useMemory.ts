/**
 * 记忆管理 composable
 *
 * 封装长期记忆的响应式加载、增删改与"自动抽取开关"（偏好），供设置页记忆管理分区使用。
 * 底层走 core/memory/longterm.ts 与 core/store/settings.ts。
 */
import { ref } from 'vue'
import type { MemoryItem } from '../../core/types'
import {
  listMemory,
  addMemory as addMemoryItem,
  updateMemory as updateMemoryItem,
  removeMemory as removeMemoryItem,
  clearMemory as clearAllMemory
} from '../../core/memory/longterm'
import { getPreferences, savePreferences } from '../../core/store/settings'

/** 记忆条目列表（响应式，按新到旧） */
const memory = ref<MemoryItem[]>([])
/** 是否自动抽取记忆 */
const autoExtract = ref(true)
/** 是否已加载 */
const loaded = ref(false)
/** 最近一次操作错误（供 UI 展示） */
const error = ref<string | null>(null)

/**
 * 包裹异步操作，捕获错误写入 error ref
 * @param fn 异步操作
 */
async function guard(fn: () => Promise<void>): Promise<void> {
  try {
    error.value = null
    await fn()
  } catch (e) {
    error.value = (e as Error)?.message ?? '操作失败'
  }
}

/** 加载记忆列表与自动抽取开关 */
async function load(): Promise<void> {
  await guard(async () => {
    memory.value = await listMemory()
    const prefs = await getPreferences()
    autoExtract.value = prefs.autoExtractMemory
  })
  loaded.value = true
}

/** 新增一条空记忆（供 UI 编辑填充） */
async function addBlank(): Promise<void> {
  await guard(async () => {
    memory.value = await addMemoryItem('新记忆', [])
  })
}

/**
 * 更新一条记忆内容
 * @param id 记忆 ID
 * @param content 新内容
 */
async function editContent(id: string, content: string): Promise<void> {
  await guard(async () => {
    memory.value = await updateMemoryItem(id, { content })
  })
}

/**
 * 删除一条记忆
 * @param id 记忆 ID
 */
async function remove(id: string): Promise<void> {
  await guard(async () => {
    memory.value = await removeMemoryItem(id)
  })
}

/** 清空全部记忆 */
async function clearAll(): Promise<void> {
  await guard(async () => {
    await clearAllMemory()
    memory.value = []
  })
}

/**
 * 设置自动抽取开关
 * @param value 是否开启
 */
async function setAutoExtract(value: boolean): Promise<void> {
  await guard(async () => {
    autoExtract.value = value
    await savePreferences({ autoExtractMemory: value })
  })
}

/** 记忆管理 composable */
export function useMemory() {
  return {
    memory,
    autoExtract,
    loaded,
    error,
    load,
    addBlank,
    editContent,
    remove,
    clearAll,
    setAutoExtract
  }
}
