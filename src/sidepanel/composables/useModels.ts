/**
 * 模型配置管理 composable
 *
 * 封装模型配置的加载、增删改与"当前选中模型"，供设置页与模型选择器共用。
 */
import { ref } from 'vue'
import type { ModelConfig } from '../../core/types'
import {
  getModels,
  saveModels,
  getPreferences,
  savePreferences,
  resolveActiveModel
} from '../../core/store/settings'
import { newId } from '../../core/util/id'

/** 模型配置列表（响应式） */
const models = ref<ModelConfig[]>([])
/** 当前选中的模型 ID */
const activeModelId = ref<string | null>(null)
/** 是否已加载 */
const loaded = ref(false)
/**
 * 最近一次操作的错误信息（null 表示无错误）。
 * 由 guard 写入，作为失败时的诊断记录保留；判成败请用各写操作的布尔返回值
 * （如 setActiveModel），不要读此 ref——并发时它是共享单例，会被别路操作覆写串扰。
 * 当前无 UI 读取点；仍导出以备未来接入或调试。
 */
const error = ref<string | null>(null)

/**
 * 包裹一次异步操作，捕获错误写入 error ref，避免未处理的 Promise rejection
 * @param fn 异步操作
 */
async function guard(fn: () => Promise<void>): Promise<boolean> {
  try {
    error.value = null
    await fn()
    return true
  } catch (e) {
    error.value = (e as Error)?.message ?? '操作失败'
    return false
  }
}

/** 从存储加载模型配置与当前选中项 */
async function load(): Promise<void> {
  await guard(async () => {
    models.value = await getModels()
    const prefs = await getPreferences()
    activeModelId.value = prefs.activeModelId
  })
  // 无论成功失败都标记已加载，避免 UI 停在空白（失败时 error 已展示）
  loaded.value = true
  subscribeStorage()
}

/** 是否已注册跨上下文存储监听（避免重复绑定） */
let storageSubscribed = false

/**
 * 监听 chrome.storage 变化，跨上下文同步模型与选中项。
 *
 * 设置页（options.html）与侧边栏（sidepanel.html）是独立 JS 上下文，各自持有本模块单例。
 * 当设置页保存写入 ag_models / ag_preferences 时，本监听在侧边栏上下文触发，重载数据，
 * 从而让侧边栏的模型选择框即时反映设置页的改动（含启用/停用、改名等）。
 */
function subscribeStorage(): void {
  if (storageSubscribed) return
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return
  storageSubscribed = true
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    // 仅在模型或偏好变化时重载；重载是幂等的，本上下文自身写入触发也无副作用
    if ('ag_models' in changes) {
      getModels()
        .then((list) => (models.value = list))
        .catch(() => undefined)
    }
    if ('ag_preferences' in changes) {
      const next = changes.ag_preferences.newValue as { activeModelId?: string | null } | undefined
      if (next && 'activeModelId' in next) activeModelId.value = next.activeModelId ?? null
    }
  })
}

/** 新增一条空模型配置并返回它 */
async function addModel(): Promise<ModelConfig> {
  const now = new Date().toISOString()
  const model: ModelConfig = {
    id: newId(),
    name: '新模型',
    modelId: '',
    provider: 'openai',
    source: 'cloud',
    group: 'general',
    apiKey: '',
    apiUrl: '',
    maxContextLength: 128000,
    temperature: 0.7,
    topP: 0.9,
    enabled: true,
    // 列表为空时新增的首个模型设为主用
    primary: models.value.length === 0,
    capabilities: {
      chat: true,
      codeGeneration: true,
      functionCalling: true,
      multimodal: false,
      longContext: true
    },
    timeout: 120,
    retryCount: 3,
    createdAt: now,
    updatedAt: now
  }
  await guard(async () => {
    models.value = [...models.value, model]
    await saveModels(models.value)
  })
  return model
}

/** 更新一条模型配置 */
async function updateModel(id: string, patch: Partial<ModelConfig>): Promise<void> {
  await guard(async () => {
    models.value = models.value.map((m) => (m.id === id ? { ...m, ...patch } : m))
    await saveModels(models.value)
  })
}

/** 删除一条模型配置（若删的是当前选中项，则清空选中） */
async function removeModel(id: string): Promise<void> {
  await guard(async () => {
    models.value = models.value.filter((m) => m.id !== id)
    await saveModels(models.value)
    if (activeModelId.value === id) {
      activeModelId.value = null
      await savePreferences({ activeModelId: null })
    }
  })
}

/**
 * 设置当前选中模型。
 * @returns 是否写库成功（调用方据此如实提示，避免并发时读共享 error ref 被别路串扰误判）
 */
async function setActiveModel(id: string | null): Promise<boolean> {
  return guard(async () => {
    activeModelId.value = id
    await savePreferences({ activeModelId: id })
  })
}

/** 获取当前生效的模型配置对象（兜底链见 resolveActiveModel） */
function getActiveModel(): ModelConfig | null {
  return resolveActiveModel(models.value, activeModelId.value)
}

/** 模型配置管理 composable */
export function useModels() {
  return {
    models,
    activeModelId,
    loaded,
    error,
    load,
    addModel,
    updateModel,
    removeModel,
    setActiveModel,
    getActiveModel
  }
}
