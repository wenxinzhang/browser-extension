/**
 * 项目配置管理 composable
 *
 * 封装项目（本地文件夹 / GitHub 仓库）的加载、增删改与「当前选中项目」，
 * 供设置页与底部项目选择器共用。模型无关——项目只决定对话上下文来源。
 */
import { ref } from 'vue'
import type { ProjectConfig, ProjectSource } from '../../core/types'
import { getProjects, saveProjects, getPreferences, savePreferences } from '../../core/store/settings'
import { newId } from '../../core/util/id'

/** 项目配置列表（响应式） */
const projects = ref<ProjectConfig[]>([])
/** 当前选中的项目 ID */
const selectedProjectId = ref<string | null>(null)
/** 是否已加载 */
const loaded = ref(false)
/** 最近一次操作的错误信息（供 UI 展示，null 表示无错误） */
const error = ref<string | null>(null)

/**
 * 包裹一次异步操作，捕获错误写入 error ref，避免未处理的 Promise rejection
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

/** 从存储加载项目配置与当前选中项 */
async function load(): Promise<void> {
  await guard(async () => {
    projects.value = await getProjects()
    const prefs = await getPreferences()
    selectedProjectId.value = prefs.selectedProjectId
  })
  loaded.value = true
  subscribeStorage()
}

/** 是否已注册跨上下文存储监听（避免重复绑定） */
let storageSubscribed = false

/**
 * 监听 chrome.storage 变化，跨上下文同步项目与选中项。
 * 设置页与侧边栏是独立 JS 上下文，各持本模块单例；一方写入 ag_projects /
 * ag_preferences 时，另一方借此重载，保证项目下拉即时反映改动。
 */
function subscribeStorage(): void {
  if (storageSubscribed) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  storageSubscribed = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if ('ag_projects' in changes) {
      getProjects()
        .then((list) => (projects.value = list))
        .catch(() => undefined)
    }
    if ('ag_preferences' in changes) {
      const next = changes.ag_preferences.newValue as { selectedProjectId?: string | null } | undefined
      if (next && 'selectedProjectId' in next) selectedProjectId.value = next.selectedProjectId ?? null
    }
  })
}

/**
 * 新增一条空项目配置并返回它
 * @param source 项目来源（本地 / 云端）
 */
async function addProject(source: ProjectSource): Promise<ProjectConfig> {
  const now = new Date().toISOString()
  const project: ProjectConfig = {
    id: newId(),
    name: source === 'local' ? '新本地项目' : '新云端项目',
    source,
    maxContextTokens: 8000,
    createdAt: now,
    updatedAt: now
  }
  await guard(async () => {
    projects.value = [...projects.value, project]
    await saveProjects(projects.value)
  })
  return project
}

/**
 * 更新一条项目配置（自动刷新 updatedAt）
 * @param id 项目 ID
 * @param patch 局部字段
 */
async function updateProject(id: string, patch: Partial<ProjectConfig>): Promise<void> {
  await guard(async () => {
    const now = new Date().toISOString()
    projects.value = projects.value.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: now } : p))
    await saveProjects(projects.value)
  })
}

/** 删除一条项目配置（若删的是当前选中项，则清空选中） */
async function removeProject(id: string): Promise<void> {
  await guard(async () => {
    projects.value = projects.value.filter((p) => p.id !== id)
    await saveProjects(projects.value)
    if (selectedProjectId.value === id) {
      selectedProjectId.value = null
      await savePreferences({ selectedProjectId: null })
    }
  })
}

/** 设置当前选中项目 */
async function setSelectedProject(id: string | null): Promise<void> {
  await guard(async () => {
    selectedProjectId.value = id
    await savePreferences({ selectedProjectId: id })
  })
}

/** 获取当前选中的项目配置对象 */
function getSelectedProject(): ProjectConfig | null {
  return projects.value.find((p) => p.id === selectedProjectId.value) ?? null
}

/** 项目配置管理 composable */
export function useProjects() {
  return {
    projects,
    selectedProjectId,
    loaded,
    error,
    load,
    addProject,
    updateProject,
    removeProject,
    setSelectedProject,
    getSelectedProject
  }
}
