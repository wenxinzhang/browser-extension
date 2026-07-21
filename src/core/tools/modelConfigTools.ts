/**
 * 模型配置工具
 *
 * 让聊天车道的智能体直接读写「模型设置」，用户一句话即可增改/切换/删除模型配置，
 * 无需打开设置页。四个工具：
 * - list_models：列出已有配置（Key 仅显示「已填/未填」，绝不回显明文）
 * - configure_model：新增或修改一条配置。新增必填仅 provider/apiUrl/modelId，
 *   其余（温度、上下文、能力等）一律默认值自动配置，不向用户索取。
 * - switch_model：按名称/标识把某个模型切为主用并即时生效
 * - delete_model：按名称/标识/ID 删除一条配置
 *
 * 安全约定（见需求决策）：
 * - 聊天不碰 API Key：configure_model 不接受 apiKey 参数；云端模型配好后提示用户去
 *   「模型设置」填 Key，避免 Key 随含它的用户消息发往云端模型而外泄。
 * - 直接依赖 core/store/settings 读写，不经 Vue composable；写库后由 chrome.storage
 *   onChanged 自动同步侧边栏模型选择器与设置页（见 useModels.subscribeStorage）。
 * - configure_model/delete_model 定为 L3（执行前弹确认框）；switch_model 为 L2（可逆、
 *   不写敏感数据，直接执行）；list_models 为 L1（只读）。风险登记见 toolCatalog。
 */
import type { Tool, ToolResult, ModelConfig, ModelProvider, ModelGroup } from '../types'
import { getModels, saveModels, getPreferences, savePreferences } from '../store/settings'
import { normalizeApiUrl } from '../llm/models'
import { newId } from '../util/id'

/** 合法 provider 值（与 ModelProvider 对齐） */
const VALID_PROVIDERS: readonly ModelProvider[] = ['openai', 'claude', 'gemini', 'ollama']
/** 合法分组值（与 ModelGroup 对齐） */
const VALID_GROUPS: readonly ModelGroup[] = ['general', 'reasoning', 'code', 'vision', 'embedding', 'rerank']
/** 云端 provider（需 API Key，本地 ollama 不需要） */
const CLOUD_PROVIDERS: ReadonlySet<ModelProvider> = new Set<ModelProvider>(['openai', 'claude', 'gemini'])
/** 各 provider 的 temperature 上限（Claude 0~1，其余 0~2） */
const TEMP_MAX: Record<ModelProvider, number> = { claude: 1, openai: 2, gemini: 2, ollama: 2 }

/** 数值范围裁剪（越界回落到边界；非有限值回退默认值） */
function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, min), max)
}

/**
 * 取整数（低于下限或非有限值回退默认值）。
 * @param v 原始值
 * @param fallback 回退默认值
 * @param min 允许的最小值（maxContextLength/timeout 需为正→1；retryCount 允许 0→不重试）
 */
function intOr(v: unknown, fallback: number, min = 1): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) && n >= min ? Math.floor(n) : fallback
}

/**
 * 按名称/标识/ID 查找一条模型配置（大小写不敏感，name 与 modelId 均可匹配）
 * @param models 现有配置
 * @param ref 用户给出的引用（名称、模型标识或 ID）
 */
function findModel(models: ModelConfig[], ref: string): ModelConfig | undefined {
  const key = ref.trim().toLowerCase()
  if (!key) return undefined
  return (
    models.find((m) => m.id.toLowerCase() === key) ??
    models.find((m) => m.name.trim().toLowerCase() === key) ??
    models.find((m) => m.modelId.trim().toLowerCase() === key)
  )
}

/** 一条模型配置的安全摘要（供工具回显：不含 Key 明文，只标注是否已填） */
function summarize(m: ModelConfig): Record<string, unknown> {
  return {
    name: m.name,
    modelId: m.modelId,
    provider: m.provider,
    source: m.source,
    group: m.group,
    apiUrl: m.apiUrl,
    enabled: m.enabled,
    primary: m.primary,
    apiKeyFilled: Boolean((m.apiKey ?? '').trim())
  }
}

/** 列出已有模型配置（只读，不回显 Key 明文） */
const listModelsTool: Tool = {
  name: 'list_models',
  description:
    '列出用户当前已配置的所有大模型（展示名、提供方、模型标识、API 地址、是否启用、是否主用、API Key 是否已填）。' +
    '当用户询问「我配了哪些模型」「当前用的什么模型」，或在增改/切换/删除前需要先了解现状时调用。' +
    '返回不含 API Key 明文，只标注 apiKeyFilled 真假。',
  parameters: { type: 'object', properties: {}, required: [] as string[] },
  async execute(): Promise<ToolResult> {
    try {
      const models = await getModels()
      if (models.length === 0) {
        return { content: '当前还没有配置任何模型。可以说「帮我配置一个 XX 模型」，我需要你提供：提供方、API 地址、模型标识。' }
      }
      const list = models.map(summarize)
      const primary = models.find((m) => m.primary)
      return {
        content: `共 ${models.length} 个模型配置：\n${JSON.stringify(list, null, 2)}`,
        card: {
          kind: 'generic',
          title: '模型配置',
          subtitle: primary ? `主用：${primary.name}` : '未设置主用模型',
          status: `${models.length} 个`
        }
      }
    } catch (e) {
      return { content: `读取模型配置失败：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    }
  }
}

/** configure_model 入参 schema（新增必填仅 provider/apiUrl/modelId，其余可选、缺省用默认值） */
const CONFIGURE_PARAMS = {
  type: 'object',
  properties: {
    target: {
      type: 'string',
      description: '要修改的现有模型的名称或模型标识；新增模型时留空。命中现有配置则改，否则按新增处理。'
    },
    provider: {
      type: 'string',
      enum: [...VALID_PROVIDERS],
      description: '提供方（新增必填）：openai=OpenAI 及大多数兼容端点(DeepSeek/Kimi 等)；claude；gemini；ollama=本地。'
    },
    apiUrl: {
      type: 'string',
      description: 'API 地址（新增必填）。只填域名即可，如 https://api.deepseek.com，系统自动补 /v1；已带路径则保持不变。'
    },
    modelId: {
      type: 'string',
      description: '模型标识（新增必填），如 deepseek-chat、claude-opus-4-8、kimi-k2。'
    },
    name: { type: 'string', description: '展示名（可选，缺省用模型标识）。' },
    group: {
      type: 'string',
      enum: [...VALID_GROUPS],
      description: '分组（可选，默认 general）：general/reasoning/code/vision/embedding/rerank。'
    },
    maxContextLength: { type: 'number', description: '最大上下文长度 token（可选，默认 128000）。' },
    temperature: { type: 'number', description: '温度（可选，默认 0.7；Claude 上限 1，其余上限 2）。' },
    topP: { type: 'number', description: 'Top P（可选，默认 0.9，范围 0~1）。' },
    timeout: { type: 'number', description: '请求超时秒数（可选，默认 120）。' },
    retryCount: { type: 'number', description: '失败重试次数（可选，默认 3）。' },
    setPrimary: { type: 'boolean', description: '是否同时设为主用模型（可选，默认否）。' }
  },
  required: [] as string[]
}

/**
 * 把指定 ID 设为主用（其余置非主用），并写 preferences.activeModelId 使其即时生效。
 * 与 resolveActiveModel 兜底链（activeModelId→primary→首个）对齐。
 * @param models 现有配置（会返回置位后的新数组）
 * @param id 目标模型 ID
 */
async function applyPrimary(models: ModelConfig[], id: string): Promise<ModelConfig[]> {
  const next = models.map((m) => ({ ...m, primary: m.id === id }))
  await saveModels(next)
  await savePreferences({ activeModelId: id })
  return next
}

/**
 * 用参数构建一条新模型配置，缺省字段一律默认值（不向用户索取高级项）。
 * @param args 工具入参
 * @param provider 已校验的 provider
 * @param isFirst 是否为列表首个（首个自动设为主用）
 */
function buildNewModel(args: Record<string, unknown>, provider: ModelProvider, isFirst: boolean): ModelConfig {
  const now = new Date().toISOString()
  const modelId = String(args.modelId ?? '').trim()
  const nameRaw = String(args.name ?? '').trim()
  const group = VALID_GROUPS.includes(args.group as ModelGroup) ? (args.group as ModelGroup) : 'general'
  return {
    id: newId(),
    name: nameRaw || modelId,
    modelId,
    provider,
    source: provider === 'ollama' ? 'local' : 'cloud',
    group,
    apiKey: '',
    apiUrl: normalizeApiUrl(String(args.apiUrl ?? ''), provider),
    maxContextLength: intOr(args.maxContextLength, 128000),
    temperature: clampNum(args.temperature, 0, TEMP_MAX[provider], 0.7),
    topP: clampNum(args.topP, 0, 1, 0.9),
    enabled: true,
    primary: isFirst || args.setPrimary === true,
    capabilities: { chat: true, codeGeneration: true, functionCalling: true, multimodal: false, longContext: true },
    timeout: intOr(args.timeout, 120),
    retryCount: intOr(args.retryCount, 3, 0),
    createdAt: now,
    updatedAt: now
  }
}

/**
 * 修改现有模型时构建增量 patch：仅映射用户实际提供的字段，未提供的保持原值。
 * temperature 按（可能更新后的）provider 上限裁剪。
 * @param args 工具入参
 * @param cur 现有配置
 */
function buildPatch(args: Record<string, unknown>, cur: ModelConfig): Partial<ModelConfig> {
  const patch: Partial<ModelConfig> = {}
  if (VALID_PROVIDERS.includes(args.provider as ModelProvider)) {
    patch.provider = args.provider as ModelProvider
    patch.source = patch.provider === 'ollama' ? 'local' : 'cloud'
  }
  const provider = patch.provider ?? cur.provider
  if (typeof args.apiUrl === 'string' && args.apiUrl.trim()) patch.apiUrl = normalizeApiUrl(args.apiUrl, provider)
  if (typeof args.modelId === 'string' && args.modelId.trim()) patch.modelId = args.modelId.trim()
  if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim()
  if (VALID_GROUPS.includes(args.group as ModelGroup)) patch.group = args.group as ModelGroup
  if (args.maxContextLength !== undefined) patch.maxContextLength = intOr(args.maxContextLength, cur.maxContextLength)
  if (args.temperature !== undefined) {
    patch.temperature = clampNum(args.temperature, 0, TEMP_MAX[provider], cur.temperature)
  } else if (patch.provider && cur.temperature > TEMP_MAX[provider]) {
    // 仅改了 provider（如 openai→claude）而未传新温度：按新上限重裁旧值，避免越界值发给不支持的 API
    patch.temperature = TEMP_MAX[provider]
  }
  if (args.topP !== undefined) patch.topP = clampNum(args.topP, 0, 1, cur.topP)
  if (args.timeout !== undefined) patch.timeout = intOr(args.timeout, cur.timeout)
  if (args.retryCount !== undefined) patch.retryCount = intOr(args.retryCount, cur.retryCount, 0)
  patch.updatedAt = new Date().toISOString()
  return patch
}

/** 新增或修改一条模型配置 */
const configureModelTool: Tool = {
  name: 'configure_model',
  description:
    '新增或修改一个大模型配置并保存到「模型设置」。新增时只需向用户索取三项：提供方(provider)、API 地址(apiUrl)、模型标识(modelId)；' +
    '其余参数（温度、上下文长度、TopP、超时、重试、能力等）一律用默认值自动配置，不要向用户询问。' +
    '重要：不要索取或填写 API Key——本工具不接受 Key。云端模型（openai/claude/gemini）配好后，请提示用户到「设置 → 模型设置」为该模型填写 API Key 才能使用。' +
    '传入 target（现有模型名称/标识）则修改该模型；不传或未命中则新增。可选 setPrimary 同时设为主用。',
  parameters: CONFIGURE_PARAMS,
  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    try {
      const models = await getModels()
      const targetRef = String(args.target ?? '').trim()
      const existing = targetRef ? findModel(models, targetRef) : undefined

      // —— 修改现有配置 ——
      if (existing) {
        const patch = buildPatch(args, existing)
        let next = models.map((m) => (m.id === existing.id ? { ...m, ...patch } : m))
        await saveModels(next)
        if (args.setPrimary === true) next = await applyPrimary(next, existing.id)
        const saved = next.find((m) => m.id === existing.id)!
        const needKey = CLOUD_PROVIDERS.has(saved.provider) && !(saved.apiKey ?? '').trim()
        return {
          content:
            `已更新模型「${saved.name}」。${args.setPrimary === true ? '并已设为主用模型。' : ''}` +
            (needKey ? `\n注意：该云端模型尚未填写 API Key，请到「设置 → 模型设置」为它填写后方可使用。` : ''),
          card: { kind: 'generic', title: saved.name, subtitle: `${saved.provider} · ${saved.modelId}`, status: '已更新' }
        }
      }

      // —— 新增配置：校验三项必填 ——
      const provider = args.provider as ModelProvider
      const missing: string[] = []
      if (!VALID_PROVIDERS.includes(provider)) missing.push('提供方(provider，如 openai/claude/gemini/ollama)')
      if (!String(args.apiUrl ?? '').trim()) missing.push('API 地址(apiUrl，如 https://api.deepseek.com)')
      if (!String(args.modelId ?? '').trim()) missing.push('模型标识(modelId，如 deepseek-chat)')
      if (missing.length > 0) {
        return {
          content: `新增模型还需要你提供：\n- ${missing.join('\n- ')}\n（其余参数我会用默认值自动配置，无需你操心。）`,
          isError: true
        }
      }

      const model = buildNewModel(args, provider, models.length === 0)
      let next = [...models, model]
      await saveModels(next)
      // buildNewModel 已按 isFirst/setPrimary 置 primary；若置了主用，需同步 activeModelId 才即时生效
      if (model.primary) next = await applyPrimary(next, model.id)
      const needKey = CLOUD_PROVIDERS.has(model.provider)
      return {
        content:
          `已新增模型「${model.name}」（${model.provider} · ${model.modelId}）。${model.primary ? '并设为主用模型。' : ''}` +
          (needKey ? `\n下一步：请到「设置 → 模型设置」为它填写 API Key，否则无法调用。` : ''),
        card: { kind: 'generic', title: model.name, subtitle: `${model.provider} · ${model.modelId}`, status: '已新增' }
      }
    } catch (e) {
      return { content: `保存模型配置失败：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    }
  }
}

/** 切换主用模型（按名称/标识） */
const switchModelTool: Tool = {
  name: 'switch_model',
  description:
    '把某个已配置的模型切换为「主用模型」并立即生效（后续对话默认用它）。' +
    '当用户说「切换到 XX 模型」「用 XX 来回答」「改用 XX」时调用。' +
    'target 为目标模型的名称或模型标识。仅在已有该模型配置时可切换；不会创建新模型。',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'string', description: '要切为主用的模型名称或模型标识，如「Kimi」「deepseek-chat」。' }
    },
    required: ['target']
  },
  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    try {
      const ref = String(args.target ?? '').trim()
      if (!ref) return { content: '请说明要切换到哪个模型（名称或模型标识）。', isError: true }
      const models = await getModels()
      const target = findModel(models, ref)
      if (!target) {
        const names = models.map((m) => m.name).join('、') || '（无）'
        return { content: `没有找到名为「${ref}」的模型。当前已配置：${names}。`, isError: true }
      }
      if (target.enabled === false) {
        return { content: `模型「${target.name}」当前处于停用状态，请先在「模型设置」启用后再切换。`, isError: true }
      }
      await applyPrimary(models, target.id)
      return {
        content: `已切换主用模型为「${target.name}」（${target.provider} · ${target.modelId}），后续对话将默认使用它。`,
        card: { kind: 'generic', title: target.name, subtitle: `${target.provider} · ${target.modelId}`, status: '已设为主用' }
      }
    } catch (e) {
      return { content: `切换模型失败：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    }
  }
}

/** 删除一条模型配置（按名称/标识/ID） */
const deleteModelTool: Tool = {
  name: 'delete_model',
  description:
    '删除一个已配置的模型。当用户明确要求「删除 XX 模型」「移除 XX」时调用。' +
    'target 为模型名称、模型标识或 ID。若删除的是当前主用模型，会自动清空主用标记（可再切换其他模型）。此操作不可撤销。',
  parameters: {
    type: 'object',
    properties: {
      target: { type: 'string', description: '要删除的模型名称、模型标识或 ID。' }
    },
    required: ['target']
  },
  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    try {
      const ref = String(args.target ?? '').trim()
      if (!ref) return { content: '请说明要删除哪个模型（名称或模型标识）。', isError: true }
      const models = await getModels()
      const target = findModel(models, ref)
      if (!target) {
        const names = models.map((m) => m.name).join('、') || '（无）'
        return { content: `没有找到名为「${ref}」的模型。当前已配置：${names}。`, isError: true }
      }
      const next = models.filter((m) => m.id !== target.id)
      await saveModels(next)
      // 删的是当前选中项则清空 activeModelId，交回 resolveActiveModel 兜底（primary→首个）
      const prefs = await getPreferences()
      if (prefs.activeModelId === target.id) await savePreferences({ activeModelId: null })
      return {
        content: `已删除模型「${target.name}」。${next.length === 0 ? '当前已无任何模型配置。' : `剩余 ${next.length} 个。`}`,
        card: { kind: 'generic', title: target.name, subtitle: `${target.provider} · ${target.modelId}`, status: '已删除' }
      }
    } catch (e) {
      return { content: `删除模型失败：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    }
  }
}

/** 模型配置工具集合 */
export const modelConfigTools: Tool[] = [listModelsTool, configureModelTool, switchModelTool, deleteModelTool]
