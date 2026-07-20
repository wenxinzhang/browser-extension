/**
 * 待确认剧本状态 composable（模块级单例）
 *
 * 读取 pendingPlaybooks 表（成功任务自动捕获的剧本草稿），提供「启用为技能」与「忽略」。
 * 启用时把草稿转成 workflow 类 SkillConfig（带 triggerRules 与 playbook 正文）经 skillService
 * 落库，再删除该草稿；忽略仅删除草稿。与正式技能列表隔离，避免未审阅内容污染列表。
 */
import { ref, computed } from 'vue'
import type { PendingPlaybook, SkillConfig } from '../../../core/types'
import * as skillService from '../../../core/skills/skillService'
import { listPendingPlaybooks, deletePendingPlaybook } from '../../../core/store/db'
import { toSkillPatch } from '../../../core/agent/playbook/promote'

/** 待确认剧本列表（响应式） */
const pending = ref<PendingPlaybook[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)

/** 待确认数量（供徽标） */
const count = computed(() => pending.value.length)

/** 包裹异步操作，统一错误捕获 */
async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    error.value = null
    return await fn()
  } catch (e) {
    error.value = (e as Error)?.message ?? '操作失败'
    return undefined
  }
}

/** 加载待确认剧本 */
async function load(): Promise<void> {
  await guard(async () => {
    pending.value = await listPendingPlaybooks()
  })
  loaded.value = true
}

/**
 * 启用一条待确认剧本：落为 workflow 类技能，成功后删除草稿。
 * @param id 待确认剧本 ID
 * @returns 新建的技能（失败为 undefined）
 */
async function enable(id: string): Promise<SkillConfig | undefined> {
  const p = pending.value.find((x) => x.id === id)
  if (!p) return undefined
  const created = await guard(() => skillService.create(toSkillPatch(p)))
  if (created) {
    await deletePendingPlaybook(id).catch(() => undefined)
    await load()
  }
  return created
}

/**
 * 忽略一条待确认剧本：仅删除草稿，不落技能。
 * @param id 待确认剧本 ID
 */
async function ignore(id: string): Promise<void> {
  const ok = await guard(() => deletePendingPlaybook(id))
  if (ok !== undefined) await load()
}

/** 待确认剧本 composable */
export function usePendingPlaybooks() {
  return { pending, count, loaded, error, load, enable, ignore }
}
