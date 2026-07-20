/**
 * 设置存储层
 *
 * 封装 chrome.storage.local 的读写：模型配置、技能、记忆、MCP Server、偏好。
 * 小体量键值数据存这里（会话消息量大，走 IndexedDB，见 db.ts）。
 */
import type {
  ModelConfig,
  ModelProvider,
  ModelSource,
  ModelGroup,
  ModelCapabilities,
  ProjectConfig,
  SkillConfig,
  SkillCategory,
  SkillContext,
  MemoryItem,
  MemoryFile,
  McpServerConfig,
  Preferences,
  ToolConfig,
  ToolPermissionConfig,
  ToolRuntimeConfig,
  SecurityPolicy
} from '../types'

/** storage key 常量 */
const KEYS = {
  models: 'ag_models',
  skills: 'ag_skills',
  memory: 'ag_memory',
  memoryFiles: 'ag_memory_files',
  mcpServers: 'ag_mcp_servers',
  preferences: 'ag_preferences',
  tools: 'ag_tools',
  securityPolicy: 'ag_security_policy',
  projects: 'ag_projects'
} as const

/** 偏好默认值 */
const DEFAULT_PREFERENCES: Preferences = {
  activeModelId: null,
  autoExtractMemory: true,
  theme: 'system',
  agentModels: { planner: null, navigator: null, validator: null },
  maxSteps: 20,
  confirmDangerousActions: true,
  explainOnSelection: true,
  modelSource: 'cloud',
  selectedProjectId: null,
  sidebarPinned: false
}

/**
 * 写操作串行队列
 *
 * chrome.storage.local.set 不保证按调用顺序完成，多次并发写全量数组时，
 * 较晚完成的旧快照可能覆盖新快照。用链式队列强制串行，避免丢更新。
 */
let writeChain: Promise<void> = Promise.resolve()

/**
 * 读取指定 key 的数组数据，不存在时返回空数组
 * @param key storage key
 */
async function readArray<T>(key: string): Promise<T[]> {
  try {
    const result = await chrome.storage.local.get(key)
    const value = result[key]
    if (Array.isArray(value)) return value as T[]
    // 容错：历史数据可能因 Vue 响应式代理序列化，被存成 { "0": {...}, "1": {...} }
    // 形式的对象。这里转回数组，避免旧数据读不出而显示为空。
    if (value && typeof value === 'object') return Object.values(value) as T[]
    return []
  } catch (e) {
    throw new Error(`读取存储失败（${key}）：${(e as Error)?.message ?? '未知错误'}`)
  }
}

/**
 * 深拷贝为纯 JSON 值，剥离 Vue 响应式代理（Proxy）
 *
 * Vue 的 ref/reactive 数组是 Proxy，直接传给 chrome.storage.local.set 序列化时
 * 会丢失"数组"身份，被存成 { "0": {...} } 形式的对象。存前先转纯值可根治。
 * @param value 任意可 JSON 序列化的值
 */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 写入指定 key 的数组数据（经串行队列，保证写入顺序）
 * @param key storage key
 * @param value 数组值
 */
function writeArray<T>(key: string, value: T[]): Promise<void> {
  const plain = toPlain(value)
  const task = writeChain.then(() => chrome.storage.local.set({ [key]: plain }))
  // 队列不因单次失败中断：吞掉链上的错误，真实错误由 task 抛给调用方
  writeChain = task.catch(() => undefined)
  return task.catch((e) => {
    throw new Error(`写入存储失败（${key}）：${(e as Error)?.message ?? '未知错误'}`)
  })
}

// ============ 模型配置 ============

/**
 * 按 provider 推断模型来源（用于回填旧数据缺失的 source 字段）
 * @param provider 提供方
 */
function inferSource(provider: ModelProvider): ModelSource {
  return provider === 'ollama' ? 'local' : 'cloud'
}

/**
 * 按 provider 给能力默认值（回填旧数据；embedding 类无对话能力由 group 另行判断）
 * @param provider 提供方
 */
function defaultCapabilities(provider: ModelProvider): ModelCapabilities {
  // 云端主流模型默认全能力；本地 ollama 保守关闭多模态
  const multimodal = provider === 'claude' || provider === 'gemini' || provider === 'openai'
  return {
    chat: true,
    codeGeneration: true,
    functionCalling: true,
    multimodal,
    longContext: true
  }
}

/**
 * 按 provider 给最大上下文默认值（token）
 * @param provider 提供方
 */
function defaultContextLength(provider: ModelProvider): number {
  const map: Record<ModelProvider, number> = {
    claude: 200000,
    gemini: 1000000,
    openai: 128000,
    ollama: 8192
  }
  return map[provider] ?? 32000
}

/**
 * 旧模型结构（迁移前，可能来自历史 storage 数据）
 * 仅列迁移需要读取的旧字段，其余按 Partial 容错。
 */
export type LegacyModelConfig = Partial<ModelConfig> & {
  /** 旧字段：模型标识（新名 modelId） */
  model?: string
  /** 旧字段：API 基址（新名 apiUrl） */
  endpoint?: string
}

/**
 * 把一条（可能是旧结构的）模型配置迁移/回填为完整的新结构 ModelConfig
 *
 * 旧数据只有 id/name/provider/source/endpoint/apiKey/model 七字段，
 * 这里补齐 modelId/apiUrl/group/能力/温度/超时等新字段，保证读出即可用、不崩。
 * @param raw 原始（旧或新）模型对象
 * @param index 在列表中的序号（用于回填 primary：首个为主用）
 */
export function migrateModel(raw: LegacyModelConfig, index: number): ModelConfig {
  const provider: ModelProvider = raw.provider ?? 'openai'
  const now = new Date().toISOString()
  return {
    id: raw.id ?? '',
    name: raw.name ?? '未命名模型',
    // 字段重命名回填：优先新字段，回退旧字段
    modelId: raw.modelId ?? raw.model ?? '',
    provider,
    source: raw.source ?? inferSource(provider),
    group: (raw.group as ModelGroup) ?? 'general',
    apiKey: raw.apiKey ?? '',
    apiUrl: raw.apiUrl ?? raw.endpoint ?? '',
    maxContextLength: raw.maxContextLength ?? defaultContextLength(provider),
    temperature: raw.temperature ?? 0.7,
    topP: raw.topP ?? 0.9,
    enabled: raw.enabled ?? true,
    // 旧数据无 primary 概念，回填时把首个模型设为主用
    primary: raw.primary ?? index === 0,
    capabilities: raw.capabilities ?? defaultCapabilities(provider),
    timeout: raw.timeout ?? 120,
    retryCount: raw.retryCount ?? 3,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now
  }
}

/** 是否为旧结构（缺少新字段的任意标志位），用于决定是否需要迁移回写 */
function isLegacy(raw: LegacyModelConfig): boolean {
  return raw.modelId === undefined || raw.apiUrl === undefined || raw.capabilities === undefined
}

/** 获取所有模型配置（自动迁移/回填旧数据为新结构） */
export async function getModels(): Promise<ModelConfig[]> {
  const raws = await readArray<LegacyModelConfig>(KEYS.models)
  const migrated = raws.map((m, i) => migrateModel(m, i))
  // 若存在旧结构，迁移后回写一次，避免每次读取都要转换。
  // 回写失败不影响本次返回（migrated 已是正确内存数据），但需留痕：否则会每次读取都
  // 重复触发同样失败的写入且无任何信号。这里记录告警，不上抛以免阻断读取。
  if (raws.some(isLegacy)) {
    await writeArray(KEYS.models, migrated).catch((e) =>
      console.warn('[AG] 模型配置迁移回写失败（本次读取不受影响，下次仍会重试）', e)
    )
  }
  return migrated
}

/** 覆盖保存所有模型配置 */
export function saveModels(models: ModelConfig[]): Promise<void> {
  return writeArray(KEYS.models, models)
}

/**
 * 从模型列表按统一兜底链解析"当前生效模型"。
 *
 * 兜底链：显式选中(activeModelId) → 主用(primary) → 首个 —— 均限定在「已启用」模型中。
 * 移除底部配置栏后 activeModelId 只有 /model 浮层会写，未手动选过时为 null；各调用方
 * （侧栏聊天/智能体任务/划词解释/记忆建议）此前各自实现兜底且已出现分叉，统一到此处消除漂移。
 * 全部停用或无模型时返回 null，调用方据此提示去设置页。
 * @param models 全部模型配置（通常来自 getModels()）
 * @param activeModelId 偏好中的显式选中项（通常来自 getPreferences().activeModelId）
 */
export function resolveActiveModel(
  models: ModelConfig[],
  activeModelId: string | null
): ModelConfig | null {
  const enabled = models.filter((m) => m.enabled !== false)
  return (
    enabled.find((m) => m.id === activeModelId) ??
    enabled.find((m) => m.primary) ??
    enabled[0] ??
    null
  )
}

// ============ 项目配置 ============

/** 获取所有项目配置（不存在时返回空数组） */
export function getProjects(): Promise<ProjectConfig[]> {
  return readArray<ProjectConfig>(KEYS.projects)
}

/** 覆盖保存所有项目配置 */
export function saveProjects(projects: ProjectConfig[]): Promise<void> {
  return writeArray(KEYS.projects, projects)
}

/**
 * 获取单个项目配置
 * @param id 项目 ID
 * @returns 命中的项目；不存在返回 null
 */
export async function getProject(id: string): Promise<ProjectConfig | null> {
  const list = await getProjects()
  return list.find((p) => p.id === id) ?? null
}

// ============ 技能 ============

/** 空触发规则默认值 */
function emptyTriggerRule() {
  return {
    keywords: [] as string[],
    excludedKeywords: [] as string[],
    regexPatterns: [] as string[],
    priority: 0,
    autoTrigger: false,
    requireConfirmation: true
  }
}

/** 空权限配置默认值 */
function emptyPermissions() {
  return {
    requiredToolIds: [] as string[],
    requiredMcpServerIds: [] as string[],
    allowedApiIds: [] as string[],
    allowedDomains: [] as string[],
    allowedDirectories: [] as string[],
    allowedRoles: [] as string[],
    requireApproval: false,
    allowAutoExecute: false
  }
}

/** 由旧技能的 context 粗略推断分类（迁移用） */
function inferCategory(context: SkillContext | undefined): SkillCategory {
  // 旧聊天技能多为对页面/选中文本做处理，归入生成类；无上下文归查询类
  return context === 'none' ? 'query' : 'generation'
}

/**
 * 旧技能结构（迁移前，可能来自历史 storage 数据）
 * 仅列迁移需读取的旧字段，其余按 Partial 容错。
 */
export type LegacySkill = Partial<SkillConfig>

/**
 * 把一条（可能是旧结构的）技能迁移/回填为完整的 SkillConfig
 *
 * 旧数据只有 id/name/icon/promptTemplate/context/builtin 六字段，
 * 这里补齐分类/状态/风险/能力/触发/权限/版本/运行统计等新字段，保证读出即可用。
 * @param raw 原始（旧或新）技能对象
 */
export function migrateSkill(raw: LegacySkill): SkillConfig {
  const now = new Date().toISOString()
  const enabled = raw.enabled ?? true
  const context: SkillContext = raw.context ?? 'none'
  return {
    // —— Skill 基础字段（运行时消费方依赖，务必保留）——
    id: raw.id ?? '',
    name: raw.name ?? '未命名技能',
    icon: raw.icon ?? '⚡',
    promptTemplate: raw.promptTemplate ?? '',
    context,
    builtin: raw.builtin ?? false,
    // —— 管理台扩展字段 ——
    code: raw.code ?? raw.id ?? '',
    description: raw.description ?? '',
    category: raw.category ?? inferCategory(context),
    status: raw.status ?? (enabled ? 'enabled' : 'disabled'),
    enabled,
    riskLevel: raw.riskLevel ?? 'L0',
    version: raw.version ?? 'v1.0.0',
    capabilities: raw.capabilities ?? [],
    command: raw.command,
    workDirectory: raw.workDirectory,
    triggerRules: raw.triggerRules ?? emptyTriggerRule(),
    permissions: raw.permissions ?? emptyPermissions(),
    applicableAgentIds: raw.applicableAgentIds ?? [],
    timeout: raw.timeout ?? 60,
    retryCount: raw.retryCount ?? 0,
    inputSchema: raw.inputSchema,
    outputSchema: raw.outputSchema,
    versions: raw.versions ?? [{ version: raw.version ?? 'v1.0.0', note: '初始版本', updatedAt: now }],
    lastRunAt: raw.lastRunAt,
    invocationCount7d: raw.invocationCount7d ?? 0,
    successCount7d: raw.successCount7d ?? 0,
    failureCount7d: raw.failureCount7d ?? 0,
    createdBy: raw.createdBy,
    createdAt: raw.createdAt ?? now,
    updatedBy: raw.updatedBy,
    updatedAt: raw.updatedAt ?? now,
    // —— workflow 类剧本正文（存在即为剧本技能；漏拷会使转正后永远匹配不上、无法注入）——
    playbook: raw.playbook
  }
}

/** 是否为旧结构（缺少新字段的标志位），用于决定是否迁移回写 */
function isLegacySkill(raw: LegacySkill): boolean {
  return raw.category === undefined || raw.triggerRules === undefined || raw.permissions === undefined
}

/** 获取所有自定义技能（自动迁移/回填旧数据为 SkillConfig） */
export async function getSkills(): Promise<SkillConfig[]> {
  const raws = await readArray<LegacySkill>(KEYS.skills)
  const migrated = raws.map(migrateSkill)
  // 若存在旧结构，迁移后回写一次；回写失败不影响本次返回（仅告警，不上抛以免阻断读取）
  if (raws.some(isLegacySkill)) {
    await writeArray(KEYS.skills, migrated).catch((e) =>
      console.warn('[AG] 技能配置迁移回写失败（本次读取不受影响，下次仍会重试）', e)
    )
  }
  return migrated
}

/** 覆盖保存所有自定义技能 */
export function saveSkills(skills: SkillConfig[]): Promise<void> {
  return writeArray(KEYS.skills, skills)
}

// ============ 记忆 ============

/** 获取所有长期记忆条目 */
export function getMemory(): Promise<MemoryItem[]> {
  return readArray<MemoryItem>(KEYS.memory)
}

/** 覆盖保存所有长期记忆条目 */
export function saveMemory(items: MemoryItem[]): Promise<void> {
  return writeArray(KEYS.memory, items)
}

// ============ 记忆文件（记忆中心） ============

/** 获取所有记忆文件（元数据；版本/日志走 IndexedDB） */
export function getMemoryFiles(): Promise<MemoryFile[]> {
  return readArray<MemoryFile>(KEYS.memoryFiles)
}

/** 覆盖保存所有记忆文件 */
export function saveMemoryFiles(files: MemoryFile[]): Promise<void> {
  return writeArray(KEYS.memoryFiles, files)
}

// ============ MCP Server ============

/** 获取所有 MCP Server 配置 */
export function getMcpServers(): Promise<McpServerConfig[]> {
  return readArray<McpServerConfig>(KEYS.mcpServers)
}

/** 覆盖保存所有 MCP Server 配置 */
export function saveMcpServers(servers: McpServerConfig[]): Promise<void> {
  return writeArray(KEYS.mcpServers, servers)
}

// ============ 工具权限 ============

/** 空工具权限配置默认值 */
export function emptyToolPermissions(): ToolPermissionConfig {
  return {
    allowedAgentIds: [],
    allowedSkillIds: [],
    allowedRoleIds: [],
    allowedDirectories: [],
    allowedDatabaseIds: [],
    allowedDomains: [],
    allowedApiIds: [],
    allowedMcpServerIds: [],
    requireApproval: false,
    requireConfirmation: false,
    allowAutoExecute: true
  }
}

/** 默认工具运行限制 */
export function defaultToolRuntime(): ToolRuntimeConfig {
  return {
    timeout: 30,
    retryCount: 0,
    maxConcurrency: 1
  }
}

/** 旧工具结构（迁移前），仅列迁移需读取的字段，其余按 Partial 容错 */
export type LegacyTool = Partial<ToolConfig>

/**
 * 把一条（可能不完整的）工具配置迁移/回填为完整的 ToolConfig
 *
 * 存储层只保存工具的“管理元数据”；真实工具的 name/description/parameters 由 catalog 提供、
 * 在服务层合并。这里保证读出的元数据结构完整、字段不缺。
 * @param raw 原始工具元数据对象
 */
export function migrateTool(raw: LegacyTool): ToolConfig {
  const now = new Date().toISOString()
  const enabled = raw.enabled ?? true
  return {
    id: raw.id ?? raw.code ?? raw.name ?? '',
    name: raw.name ?? '未命名工具',
    code: raw.code ?? raw.id ?? raw.name ?? '',
    description: raw.description ?? '',
    category: raw.category ?? 'external',
    status: raw.status ?? (enabled ? 'enabled' : 'disabled'),
    enabled,
    riskLevel: raw.riskLevel ?? 'L0',
    version: raw.version ?? 'v1.0.0',
    icon: raw.icon,
    builtin: raw.builtin ?? false,
    registered: raw.registered ?? false,
    protocol: raw.protocol,
    command: raw.command,
    apiUrl: raw.apiUrl,
    method: raw.method,
    workDirectory: raw.workDirectory,
    inputSchema: raw.inputSchema,
    outputSchema: raw.outputSchema,
    permissions: { ...emptyToolPermissions(), ...raw.permissions },
    runtime: { ...defaultToolRuntime(), ...raw.runtime },
    invocationCountToday: raw.invocationCountToday,
    lastRunAt: raw.lastRunAt,
    versions: raw.versions ?? [{ version: raw.version ?? 'v1.0.0', note: '初始版本', updatedAt: now }],
    createdAt: raw.createdAt ?? now,
    createdBy: raw.createdBy,
    updatedAt: raw.updatedAt ?? now,
    updatedBy: raw.updatedBy
  }
}

/** 是否为旧结构（缺少必要字段），用于决定是否迁移回写 */
function isLegacyTool(raw: LegacyTool): boolean {
  return raw.permissions === undefined || raw.runtime === undefined || raw.category === undefined
}

/**
 * 获取所有工具管理元数据（自动迁移/回填）
 *
 * 注意：这里返回的是“存储层元数据”，不含真实工具的运行时定义。
 * 服务层（toolAdmin）会把它与 catalog 的真实工具合并。
 */
export async function getTools(): Promise<ToolConfig[]> {
  const raws = await readArray<LegacyTool>(KEYS.tools)
  const migrated = raws.map(migrateTool)
  if (raws.some(isLegacyTool)) {
    await writeArray(KEYS.tools, migrated).catch((e) =>
      console.warn('[AG] 工具配置迁移回写失败（本次读取不受影响，下次仍会重试）', e)
    )
  }
  return migrated
}

/** 覆盖保存所有工具管理元数据 */
export function saveTools(tools: ToolConfig[]): Promise<void> {
  return writeArray(KEYS.tools, tools)
}

// ============ 全局安全策略 ============

/** 危险命令模式种子（与 skillService 的 DANGEROUS_PATTERNS 同源，收敛到策略中） */
const DEFAULT_COMMAND_BLOCKLIST: string[] = [
  'rm -rf',
  'drop table',
  'drop database',
  'truncate',
  'sudo',
  'chmod 777',
  'mkfs',
  'dd if=',
  ':(){:|:&};:',
  'shutdown',
  'reboot'
]

/** 安全策略默认值 */
export function defaultSecurityPolicy(): SecurityPolicy {
  return {
    autoApproveMaxRisk: 'L2',
    forbidAutoExecuteFrom: 'L4',
    requireConfirmFrom: 'L3',
    commandBlocklist: [...DEFAULT_COMMAND_BLOCKLIST],
    allowedDirectories: [],
    allowedDomains: [],
    confirmDangerousActions: true,
    maskSecretsInLogs: true,
    blockToolsExceedingPolicy: true
  }
}

/**
 * 获取全局安全策略（合并默认值，容错缺失字段）
 *
 * confirmDangerousActions 若策略未显式设置，则从 Preferences 迁移回填，保持向后兼容
 * （现有 executor.ts 读的是 Preferences.confirmDangerousActions）。
 */
export async function getSecurityPolicy(): Promise<SecurityPolicy> {
  try {
    const result = await chrome.storage.local.get(KEYS.securityPolicy)
    const stored = result[KEYS.securityPolicy] as Partial<SecurityPolicy> | undefined
    const base = defaultSecurityPolicy()
    if (stored?.confirmDangerousActions === undefined) {
      // 策略未落地时，沿用偏好里的旧开关
      const prefs = await getPreferences()
      base.confirmDangerousActions = prefs.confirmDangerousActions
    }
    return { ...base, ...stored }
  } catch (e) {
    throw new Error(`读取安全策略失败：${(e as Error)?.message ?? '未知错误'}`)
  }
}

/** 局部更新全局安全策略（经串行队列，保证写入顺序） */
export async function saveSecurityPolicy(patch: Partial<SecurityPolicy>): Promise<void> {
  const current = await getSecurityPolicy()
  const next = toPlain({ ...current, ...patch, updatedAt: new Date().toISOString() })
  const task = writeChain.then(() =>
    chrome.storage.local.set({ [KEYS.securityPolicy]: next })
  )
  writeChain = task.catch(() => undefined)
  return task.catch((e) => {
    throw new Error(`写入安全策略失败：${(e as Error)?.message ?? '未知错误'}`)
  })
}

// ============ 偏好 ============

/** 获取用户偏好（合并默认值，容错缺失字段） */
export async function getPreferences(): Promise<Preferences> {
  try {
    const result = await chrome.storage.local.get(KEYS.preferences)
    const stored = result[KEYS.preferences] as Partial<Preferences> | undefined
    return { ...DEFAULT_PREFERENCES, ...stored }
  } catch (e) {
    throw new Error(`读取偏好失败：${(e as Error)?.message ?? '未知错误'}`)
  }
}

/** 局部更新用户偏好（经串行队列，保证写入顺序） */
export async function savePreferences(patch: Partial<Preferences>): Promise<void> {
  const current = await getPreferences()
  const next = toPlain({ ...current, ...patch })
  const task = writeChain.then(() =>
    chrome.storage.local.set({ [KEYS.preferences]: next })
  )
  writeChain = task.catch(() => undefined)
  return task.catch((e) => {
    throw new Error(`写入偏好失败：${(e as Error)?.message ?? '未知错误'}`)
  })
}
