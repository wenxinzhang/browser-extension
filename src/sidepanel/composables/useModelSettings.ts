/**
 * 模型设置草稿态 composable
 *
 * 设置页三栏交互的核心：选中一个模型 → 载入草稿 → 编辑 → 校验 → 保存。
 * 草稿与已存数据隔离（编辑不即时落库），保存时只更新当前模型、不影响其他模型。
 * 模块级单例，供 ModelSettings 各子面板共享。
 */
import { ref, computed } from 'vue'
import type { ModelConfig, ModelProvider, Message } from '../../core/types'
import { chat } from '../../core/llm'
import { listModels, type RemoteModel } from '../../core/llm/models'
import { useModels } from './useModels'

/** 各 provider 的 temperature 上限（Claude 为 0~1，其余 0~2） */
const TEMP_MAX: Record<ModelProvider, number> = {
  claude: 1,
  openai: 2,
  gemini: 2,
  ollama: 2
}

/** 云端 provider 集合（需要 API Key，本地 ollama 不需要） */
const CLOUD_PROVIDERS: ReadonlySet<ModelProvider> = new Set<ModelProvider>(['openai', 'claude', 'gemini'])

/** 当前选中编辑的模型 ID */
const selectedId = ref<string | null>(null)
/** 编辑草稿（选中模型的工作副本，与已存数据隔离） */
const draft = ref<ModelConfig | null>(null)
/** 保存中标志 */
const saving = ref(false)

/** 取当前 provider 的 temperature 上限 */
export function tempMaxOf(provider: ModelProvider): number {
  return TEMP_MAX[provider] ?? 2
}

/** 深拷贝为纯对象（剥离响应式代理，隔离草稿与源数据） */
function clone(m: ModelConfig): ModelConfig {
  return JSON.parse(JSON.stringify(m)) as ModelConfig
}

/** 已存的选中模型（草稿的比较基准） */
const storedSelected = computed<ModelConfig | null>(() => {
  const { models } = useModels()
  return models.value.find((m) => m.id === selectedId.value) ?? null
})

/** 草稿是否与已存数据不同（有未保存改动） */
const isDirty = computed<boolean>(() => {
  if (!draft.value || !storedSelected.value) return false
  return JSON.stringify(draft.value) !== JSON.stringify(storedSelected.value)
})

/**
 * 选中一个模型并载入草稿（覆盖当前草稿）
 * @param id 模型 ID
 */
function select(id: string): void {
  const { models } = useModels()
  const m = models.value.find((x) => x.id === id)
  if (!m) return
  selectedId.value = id
  draft.value = clone(m)
  // 切换模型：中断可能在飞行中的拉取，并清空上一份结果，避免把 A 账号的模型列表串到 B
  fetchController?.abort()
  remoteModels.value = []
}

/** 若尚未选中且列表非空，默认选中首个模型 */
function selectFirstIfNeeded(): void {
  const { models } = useModels()
  if (!selectedId.value && models.value.length > 0) {
    select(models.value[0].id)
  }
}

/**
 * 局部更新草稿字段（不落库）
 * @param patch 局部字段
 */
function updateDraft(patch: Partial<ModelConfig>): void {
  if (!draft.value) return
  draft.value = { ...draft.value, ...patch }
}

/** 逐字段校验错误（字段名 → 错误文案），空对象表示通过 */
const errors = ref<Record<string, string>>({})

/**
 * 规范化 API 地址：用户只填裸域名（无路径）时按 provider 自动补版本段
 * （gemini→/v1beta，其余→/v1）；已带任意路径则原样保留，尊重用户显式输入。
 * 无法解析为合法 URL 时仅去尾部斜杠兜底，不强行改写。
 * @param url 用户输入的地址
 * @param provider 该模型的 provider（决定补哪个版本段）
 */
export function normalizeApiUrl(url: string, provider: ModelConfig['provider']): string {
  const trimmed = url.trim().replace(/\/+$/, '')
  if (!trimmed) return trimmed
  let u: URL
  try {
    u = new URL(trimmed)
  } catch {
    return trimmed
  }
  // 已有路径段（/v1、/v1beta、自建网关前缀等）视为用户已指定，不再补
  if (u.pathname && u.pathname !== '/') return trimmed
  const seg = provider === 'gemini' ? '/v1beta' : '/v1'
  return `${u.origin}${seg}`
}

/**
 * 校验草稿，产出逐字段错误；返回是否通过
 * 必填：模型标识、API 地址；云端 provider 还需 API Key。（名称已不再作为字段，保存时用标识兜底）
 * 范围：温度 0~上限、TopP 0~1、上下文/超时/重试为正整数。
 */
function validate(): boolean {
  const d = draft.value
  const e: Record<string, string> = {}
  if (!d) {
    errors.value = e
    return true
  }
  if (!d.modelId.trim()) e.modelId = '请填写模型标识'
  if (!d.apiUrl.trim()) e.apiUrl = '请填写 API 地址'
  // 云端 provider 必须有 API Key（本地 ollama 可空）——把远端 401 提前到保存时本地拦截
  if (CLOUD_PROVIDERS.has(d.provider) && !(d.apiKey ?? '').trim()) {
    e.apiKey = '云端模型需要填写 API Key'
  }
  const tmax = tempMaxOf(d.provider)
  if (d.temperature < 0 || d.temperature > tmax) e.temperature = `温度需在 0~${tmax} 之间`
  if (d.topP < 0 || d.topP > 1) e.topP = 'Top P 需在 0~1 之间'
  if (!Number.isFinite(d.maxContextLength) || d.maxContextLength <= 0) e.maxContextLength = '上下文长度需为正整数'
  if (!Number.isFinite(d.timeout) || d.timeout <= 0) e.timeout = '超时时间需为正数'
  if (!Number.isFinite(d.retryCount) || d.retryCount < 0) e.retryCount = '重试次数不能为负'
  errors.value = e
  return Object.keys(e).length === 0
}

/**
 * 保存草稿：校验通过后只更新当前模型（不触碰其他模型），并刷新 updatedAt。
 * temperature 按 provider 上限 clamp，避免越界值发给不支持的 API。
 * @returns 是否保存成功
 */
async function save(): Promise<boolean> {
  if (!draft.value || !selectedId.value) return false
  if (!validate()) return false
  const { updateModel } = useModels()
  saving.value = true
  try {
    const d = draft.value
    const tmax = tempMaxOf(d.provider)
    const patch: Partial<ModelConfig> = {
      ...d,
      // 名称已不作为可编辑字段：空或仍是默认占位「新模型」时用模型标识兜底，
      // 保证列表/选择器有可读展示名（与 applyRemoteModel 的哨兵判断对齐；
      // 手动填标识、未经 applyRemoteModel 的路径也能正确兜底，不会都叫「新模型」）
      name: !d.name.trim() || d.name.trim() === '新模型' ? d.modelId.trim() : d.name.trim(),
      // 裸域名自动补版本段后落库（已带路径则原样）
      apiUrl: normalizeApiUrl(d.apiUrl, d.provider),
      temperature: Math.min(Math.max(d.temperature, 0), tmax),
      topP: Math.min(Math.max(d.topP, 0), 1),
      updatedAt: new Date().toISOString()
    }
    await updateModel(selectedId.value, patch)
    // 保存后草稿与库一致，isDirty 归零
    draft.value = clone({ ...d, ...patch })
    return true
  } finally {
    saving.value = false
  }
}

/** 连通性测试结果 */
export interface TestResult {
  ok: boolean
  /** 成功或失败的说明文案 */
  message: string
}

/** 连通性测试进行中标志 */
const testing = ref(false)

/**
 * 测试当前草稿的连通性：用草稿配置发一条极短对话，只要拿到首个响应块（或正常收尾）即判定连通。
 * 复用统一 chat() 流式接口，故对 openai/claude/gemini/ollama 均适用；不落库、不改草稿。
 * 校验失败（必填项缺失等）直接返回错误，不发起网络请求，把远端 4xx 提前到本地拦截。
 * 超时按草稿 timeout（秒）计，封顶 20s，避免误填的超大超时把测试卡死。
 * @returns 测试结果（ok + 文案）
 */
async function testConnection(): Promise<TestResult> {
  if (!draft.value) return { ok: false, message: '请先选择一个模型' }
  if (!validate()) return { ok: false, message: '请先修正表单中的错误' }

  // 测试用配置：强制 retryCount=0，让连不通的端点快速诚实地反馈，
  // 不在后台默默重试 retryCount 次再报错（否则用户点「测试」要等好几轮）。
  const cfg: ModelConfig = { ...draft.value, retryCount: 0 }
  const controller = new AbortController()
  const timeoutMs = Math.min(Math.max((cfg.timeout || 0) * 1000, 1000), 20000)
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  testing.value = true
  try {
    const probe: Message[] = [
      { id: 'probe', role: 'user', content: 'ping', createdAt: Date.now() }
    ]
    // 只要首个增量到达（哪怕空串）即证明握手成功；随后立即中断，不必等模型说完。
    for await (const _delta of chat(cfg, probe, { signal: controller.signal })) {
      void _delta
      controller.abort()
      return { ok: true, message: '连接成功，模型可正常响应' }
    }
    // 生成器正常收尾也算连通（部分实现可能不产出增量）
    return { ok: true, message: '连接成功' }
  } catch (err) {
    // 主动中断（拿到首块后 abort）不算失败，已在上面 return；走到这里的中断只可能是超时。
    // 两种超时来源都识别：外层 controller.abort()→AbortError；chat 内层 fetch 超时→TimeoutError。
    if (err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      return { ok: false, message: `连接超时（${Math.round(timeoutMs / 1000)}s 内无响应）` }
    }
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, message: `连接失败：${msg}` }
  } finally {
    clearTimeout(timer)
    testing.value = false
  }
}

/** 拉取到的可用模型列表（供「模型标识」下拉选择；空表示尚未拉取或无结果） */
const remoteModels = ref<RemoteModel[]>([])
/** 拉取模型列表进行中标志 */
const fetchingModels = ref(false)
/** 当前在飞行中的拉取请求控制器（切换模型时中断，避免旧结果串到新草稿） */
let fetchController: AbortController | null = null

/** 拉取模型结果（message 为空串表示已被切换取消，调用方应静默、不弹提示） */
export interface FetchModelsResult {
  ok: boolean
  message: string
  count: number
}

/**
 * 拉取当前草稿账号下可用的模型列表（填好 Key + API 地址后调用）。
 * 结果写入 remoteModels 供 UI 下拉；不落库、不改草稿其他字段。
 * 请求期间若用户切换到别的模型，结果按发起时的 selectedId 校验后丢弃，防止串账号。
 * @returns 结果（ok + 文案 + 条数）；message 为空表示被切换取消
 */
async function fetchModels(): Promise<FetchModelsResult> {
  if (!draft.value) return { ok: false, message: '请先选择一个模型', count: 0 }
  const d = draft.value
  if (!d.apiUrl.trim()) {
    errors.value = { ...errors.value, apiUrl: '请先填写 API 地址' }
    return { ok: false, message: '请先填写 API 地址', count: 0 }
  }
  if (CLOUD_PROVIDERS.has(d.provider) && !(d.apiKey ?? '').trim()) {
    errors.value = { ...errors.value, apiKey: '云端模型需要填写 API Key' }
    return { ok: false, message: '请先填写 API Key', count: 0 }
  }

  // 裸域名先补全版本段；若有变化写回草稿，让用户直观看到「不用加 /v1」的自动补全结果
  const normalizedUrl = normalizeApiUrl(d.apiUrl, d.provider)
  if (normalizedUrl !== d.apiUrl) updateDraft({ apiUrl: normalizedUrl })

  // 记录发起时的模型；中断上一次未完成的拉取，另起本次
  const startId = selectedId.value
  fetchController?.abort()
  fetchController = new AbortController()
  const signal = fetchController.signal

  fetchingModels.value = true
  try {
    const list = await listModels({ ...d, apiUrl: normalizedUrl }, signal)
    // 请求返回时用户已切走：丢弃结果，静默（空 message），不污染新草稿
    if (selectedId.value !== startId || !draft.value) return { ok: false, message: '', count: 0 }
    remoteModels.value = list
    if (list.length === 0) {
      return { ok: false, message: '未获取到可用模型（该端点可能不支持列表接口）', count: 0 }
    }
    // 仅一个模型：直接回填省一步选择
    if (list.length === 1) applyRemoteModel(list[0])
    return { ok: true, message: `已拉取 ${list.length} 个可用模型`, count: list.length }
  } catch (err) {
    // 主动中断（切换模型触发）不算失败，静默处理
    if (signal.aborted) return { ok: false, message: '', count: 0 }
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, message: msg, count: 0 }
  } finally {
    // 仅在仍是本次请求时复位 loading（避免被后一次请求的状态误清）
    if (fetchController?.signal === signal) fetchingModels.value = false
  }
}

/**
 * 选中一个远端模型并自动回填草稿：模型标识必填；上下文长度、多模态能力、
 * 分组按 provider 元信息智能推断。名称字段已移除，随标识同步（留空或仍为默认「新模型」时）。
 * @param m 远端模型条目
 */
function applyRemoteModel(m: RemoteModel): void {
  if (!draft.value) return
  const patch: Partial<ModelConfig> = { modelId: m.id }
  // 名称非用户可见字段：仅在空或仍是默认占位「新模型」时随标识更新，不动老模型的自定义名
  const cur = draft.value.name.trim()
  if (!cur || cur === '新模型') patch.name = m.label ?? m.id
  if (typeof m.contextLength === 'number' && m.contextLength > 0) patch.maxContextLength = m.contextLength
  if (m.multimodal !== undefined) {
    patch.capabilities = { ...draft.value.capabilities, multimodal: m.multimodal }
  }
  // 分组仅在用户仍用默认 general 时按能力推断，不覆盖手动分组。
  // 推理优先于视觉（推理是更专门的定位；兼具二者时归推理）。
  if (draft.value.group === 'general') {
    if (m.reasoning) patch.group = 'reasoning'
    else if (m.multimodal) patch.group = 'vision'
  }
  updateDraft(patch)
}

/** 取消编辑：把草稿还原为已存数据 */
function cancel(): void {
  if (storedSelected.value) draft.value = clone(storedSelected.value)
  errors.value = {}
}

/** 新增一个模型并立即选中编辑 */
async function addAndSelect(): Promise<void> {
  const { addModel } = useModels()
  const m = await addModel()
  select(m.id)
}

/**
 * 删除一个模型；若删的是当前选中项，选中切换到剩余首个（无则清空）
 * @param id 模型 ID
 */
async function remove(id: string): Promise<void> {
  const { models, removeModel } = useModels()
  await removeModel(id)
  if (selectedId.value === id) {
    selectedId.value = null
    draft.value = null
    const next = models.value[0]
    if (next) select(next.id)
  }
}

/** 模型设置草稿态 composable */
export function useModelSettings() {
  return {
    selectedId,
    draft,
    saving,
    testing,
    errors,
    isDirty,
    storedSelected,
    remoteModels,
    fetchingModels,
    select,
    selectFirstIfNeeded,
    updateDraft,
    validate,
    save,
    testConnection,
    fetchModels,
    applyRemoteModel,
    cancel,
    addAndSelect,
    remove
  }
}



