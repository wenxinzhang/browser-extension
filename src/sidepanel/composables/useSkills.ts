/**
 * 技能读取 composable（侧边栏运行时）
 *
 * 合并内置技能与用户自定义技能，供命令系统消费（只读 Skill 基础字段）。
 * 自定义技能的增删改在设置页「Skills 管理」通过 core/skills/skillService 完成；
 * 此处监听 chrome.storage 变更自动重载，保证设置页改动后侧边栏命令即时同步。
 */
import { ref, computed } from 'vue'
import type { Skill, SkillConfig } from '../../core/types'
import { getSkills } from '../../core/store/settings'
import { builtinSkills } from '../../core/skills/builtin'

/** 自定义技能列表（响应式，完整 SkillConfig） */
const custom = ref<SkillConfig[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 最近一次操作错误 */
const error = ref<string | null>(null)

/** 全部技能：内置在前，自定义在后（运行时只消费 Skill 基础字段） */
const allSkills = computed<Skill[]>(() => [...builtinSkills, ...custom.value])

/**
 * 包裹异步操作，捕获错误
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

/** 加载自定义技能 */
async function load(): Promise<void> {
  await guard(async () => {
    custom.value = await getSkills()
  })
  loaded.value = true
}

/** 是否已注册 storage 监听（避免重复绑定） */
let listening = false

/**
 * 监听 chrome.storage 变更，设置页改动技能后侧边栏自动重载
 * （只重载数据，不刷新页面、不清空聊天、不重启智能体）
 */
function ensureStorageSync(): void {
  if (listening || typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  listening = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.ag_skills) return
    // 仅在已加载过的上下文才重载，避免无谓读取
    if (loaded.value) void load()
  })
}

/** 技能读取 composable */
export function useSkills() {
  ensureStorageSync()
  return { custom, allSkills, loaded, error, load }
}
