/**
 * 偏好管理 composable
 *
 * 封装通用偏好与按智能体分配模型的加载与保存，供 Options 页使用。
 */
import { ref } from 'vue'
import type { AgentModelMap, Preferences } from '../../core/types'
import { getPreferences, savePreferences } from '../../core/store/settings'

/** 当前偏好（响应式） */
const prefs = ref<Preferences | null>(null)
/** 是否已加载 */
const loaded = ref(false)
/** 错误信息 */
const error = ref<string | null>(null)

/** 从存储加载偏好 */
async function load(): Promise<void> {
  try {
    error.value = null
    prefs.value = await getPreferences()
  } catch (e) {
    error.value = (e as Error)?.message ?? '读取偏好失败'
  }
  loaded.value = true
}

/**
 * 局部更新并保存偏好
 * @param patch 偏好补丁
 */
async function update(patch: Partial<Preferences>): Promise<void> {
  if (!prefs.value) return
  const next = { ...prefs.value, ...patch }
  prefs.value = next
  try {
    error.value = null
    await savePreferences(patch)
  } catch (e) {
    error.value = (e as Error)?.message ?? '保存偏好失败'
  }
}

/**
 * 更新某个智能体的模型分配
 * @param role 智能体角色
 * @param modelId 模型 ID（null 表示回退默认）
 */
async function setAgentModel(role: keyof AgentModelMap, modelId: string | null): Promise<void> {
  if (!prefs.value) return
  const agentModels = { ...prefs.value.agentModels, [role]: modelId }
  await update({ agentModels })
}

/** 偏好管理 composable */
export function usePreferences() {
  return { prefs, loaded, error, load, update, setAgentModel }
}
