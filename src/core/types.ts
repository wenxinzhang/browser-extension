/**
 * 核心类型定义
 *
 * 全项目共享的数据结构：模型配置、消息、会话、工具、技能、记忆、MCP。
 * 各模块只依赖此文件，避免类型分散与循环依赖。
 */

// ============ 模型配置 ============

/** 模型提供方：openai 兼容（含 Ollama/LM Studio 等）、Anthropic Claude、Google Gemini、本地 Ollama */
export type ModelProvider = 'openai' | 'claude' | 'gemini' | 'ollama'

/** 模型来源：本地（如 Ollama/LM Studio）或云端（OpenAI/Claude/Gemini 等） */
export type ModelSource = 'local' | 'cloud'

/** 模型分组：按用途归类，供设置页分组展示与筛选 */
export type ModelGroup =
  | 'general' // 通用大模型
  | 'reasoning' // 推理模型
  | 'code' // 代码模型
  | 'vision' // 视觉/多模态
  | 'embedding' // 向量嵌入
  | 'rerank' // 重排序
  | 'audio' // 语音
  | 'custom' // 自定义

/** 模型能力开关（决定该模型能否用于对话/工具调用/多模态等；非纯 UI，参与运行时校验） */
export interface ModelCapabilities {
  /** 对话能力：支持自然语言对话与问答 */
  chat: boolean
  /** 代码生成：支持代码生成与补全 */
  codeGeneration: boolean
  /** 函数调用：支持工具与 API 函数调用（不支持则智能体降级为纯聊天） */
  functionCalling: boolean
  /** 多模态理解：支持图像、文档等多模态输入 */
  multimodal: boolean
  /** 长文本处理：支持超长文本理解与生成 */
  longContext: boolean
}

/** 一条模型配置（用户自带，存 chrome.storage.local） */
export interface ModelConfig {
  /** 唯一 ID */
  id: string
  /** 展示名（如 "Claude 3.5 Sonnet"） */
  name: string
  /** 模型标识（如 deepseek-chat / claude-3-5-sonnet-20240620；旧字段名 model） */
  modelId: string
  /** 提供方 */
  provider: ModelProvider
  /** 来源：本地 / 云端（旧数据读取时按 provider 回填） */
  source: ModelSource
  /** 模型分组 */
  group: ModelGroup
  /** API 密钥（仅存本地；本地模型可留空，故可选） */
  apiKey?: string
  /** API 基址（如 https://api.openai.com/v1；旧字段名 endpoint） */
  apiUrl: string
  /** 最大上下文长度（token） */
  maxContextLength: number
  /** 默认温度（0~2） */
  temperature: number
  /** 默认 Top P（0~1） */
  topP: number
  /** 是否启用（停用后不出现在模型选择框） */
  enabled: boolean
  /** 是否为主用模型（同一时刻仅一个为 true） */
  primary: boolean
  /** 模型能力 */
  capabilities: ModelCapabilities
  /** 请求超时时间（秒） */
  timeout: number
  /** 请求超时或失败时的自动重试次数 */
  retryCount: number
  /** 创建时间（ISO 字符串） */
  createdAt?: string
  /** 更新时间（ISO 字符串） */
  updatedAt?: string
}

// ============ 项目配置 ============

/** 项目来源：本地（本机文件夹）或云端（GitHub 仓库）。与模型无关。 */
export type ProjectSource = 'local' | 'cloud'

/**
 * 一个「项目」配置：把本机文件夹或 GitHub 仓库的文件作为对话上下文。
 * 存 chrome.storage.local（ag_projects）。本地目录句柄本身存 IndexedDB，
 * 这里只保留其引用键与展示名（句柄不可序列化进 storage.local）。
 */
export interface ProjectConfig {
  /** 唯一 ID */
  id: string
  /** 展示名 */
  name: string
  /** 来源：本地 / 云端 */
  source: ProjectSource
  /** 本地：IndexedDB 中目录句柄的键（source==='local' 时有值） */
  localDirKey?: string
  /** 本地：目录展示名（handle.name，仅用于展示） */
  localDirName?: string
  /** 云端：GitHub 仓库地址（如 https://github.com/owner/repo） */
  repoUrl?: string
  /** 云端：分支（缺省用仓库默认分支） */
  repoBranch?: string
  /** 云端：可选的 GitHub Personal Access Token（仅存本地，用于私有仓库/提额） */
  githubToken?: string
  /** 纳入上下文的文件通配（缺省用内置的常见源码/文档集合） */
  includeGlobs?: string[]
  /** 注入对话的上下文 token 预算上限（缺省 8000） */
  maxContextTokens?: number
  /** 创建时间（ISO 字符串） */
  createdAt: string
  /** 更新时间（ISO 字符串） */
  updatedAt: string
}

// ============ 消息与会话 ============

/** 消息角色 */
export type MessageRole = 'system' | 'user' | 'assistant' | 'tool'

/** 一次工具调用请求（模型发起） */
export interface ToolCall {
  id: string
  name: string
  /** 原始参数 JSON 字符串 */
  arguments: string
}

/** 一条对话消息 */
export interface Message {
  id: string
  role: MessageRole
  content: string
  /** assistant 消息可能携带的工具调用 */
  toolCalls?: ToolCall[]
  /** tool 消息对应的 toolCallId */
  toolCallId?: string
  /** tool 消息对应的工具名（用于 UI 展示） */
  toolName?: string
  /** tool 消息携带的富卡片数据（供 UI 渲染） */
  card?: ToolResultCard
  /** tool 消息是否为错误结果 */
  isError?: boolean
  /** 建议动作 chips（模型产出的后续动作文案） */
  suggestions?: string[]
  /**
   * 本轮回复所走的路由车道（knowledge/web 时 UI 展示徽标；chat 不展示）。
   * 内联联合而非引用 router/types 的 Route，避免 core/types 反向依赖 router 模块；
   * 二者须保持同步（见 core/router/types.ts 的 Route）。
   */
  route?: 'chat' | 'knowledge' | 'web' | 'agent'
  /** 毫秒时间戳 */
  createdAt: number
}

/** 一个会话线程 */
export interface Thread {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

// ============ 工具 ============

/** JSON Schema（供模型 function calling，结构宽松） */
export type JSONSchema = Record<string, unknown>

/** 工具执行结果 */
export interface ToolResult {
  /** 回灌给模型的文本结果 */
  content: string
  /** 是否为错误结果 */
  isError?: boolean
  /** 供 UI 渲染富卡片的结构化数据 */
  card?: ToolResultCard
}

/** 工具结果富卡片（如"已打开页面"卡） */
export interface ToolResultCard {
  kind: 'page-opened' | 'generic'
  title: string
  subtitle?: string
  url?: string
  status?: string
}

/** 统一工具抽象：内置工具 / 技能 / MCP 工具都实现它 */
export interface Tool {
  name: string
  description: string
  parameters: JSONSchema
  execute(args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult>
}

// ============ 工具权限管理台（ToolConfig 是运行时 Tool 的管理层元数据，二者并存不互替） ============
//
// 运行时 Tool（上方接口）只有 name/description/parameters/execute，无任何管理维度。
// 管理台以工具 name 为关联键，叠加分类/风险/启停/权限/运行限制等元数据，存 chrome.storage.local（键 ag_tools）。
// 代码里真实存在的工具（内置 + MCP）标记 builtin+registered；用户自建工具 builtin=false。

/** 工具分类（与设计图 7 类一致） */
export type ToolCategory =
  | 'cli' // CLI 工具
  | 'api' // API 接口
  | 'database' // 数据库
  | 'file' // 文件系统
  | 'page' // 页面操作
  | 'browser' // 浏览器控制
  | 'external' // 外部服务

/** 工具风险等级（L0 最低 … L5 最高危，与技能/记忆同构） */
export type ToolRiskLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5'

/** 工具运行状态 */
export type ToolStatus = 'enabled' | 'disabled' | 'error' | 'pending_approval'

/** 工具调用协议 */
export type ToolProtocol = 'cli' | 'http' | 'mcp' | 'internal'

/** 工具权限配置 */
export interface ToolPermissionConfig {
  /** 允许调用的智能体 ID */
  allowedAgentIds: string[]
  /** 允许调用的 Skill ID */
  allowedSkillIds: string[]
  /** 允许的角色 */
  allowedRoleIds: string[]
  /** 允许访问的目录 */
  allowedDirectories: string[]
  /** 允许访问的数据库 ID */
  allowedDatabaseIds: string[]
  /** 允许访问的域名 */
  allowedDomains: string[]
  /** 允许调用的 API ID */
  allowedApiIds: string[]
  /** 允许调用的 MCP Server ID */
  allowedMcpServerIds: string[]
  /** 是否需要审批 */
  requireApproval: boolean
  /** 是否需要二次确认 */
  requireConfirmation: boolean
  /** 是否允许自动执行 */
  allowAutoExecute: boolean
}

/** 工具运行限制 */
export interface ToolRuntimeConfig {
  /** 超时时间（秒） */
  timeout: number
  /** 重试次数 */
  retryCount: number
  /** 并发上限 */
  maxConcurrency: number
  /** 每分钟调用次数上限 */
  rateLimitPerMinute?: number
  /** 每日调用次数上限 */
  dailyLimit?: number
  /** 最大输入长度（字节） */
  maxInputSize?: number
  /** 最大输出长度（字节） */
  maxOutputSize?: number
}

/** 工具一个历史版本条目 */
export interface ToolVersion {
  version: string
  note: string
  updatedAt: string
  updatedBy?: string
}

/** 工具单次运行日志（存 IndexedDB） */
export interface ToolRunLog {
  id: string
  /** 所属工具 ID */
  toolId: string
  /** 执行时间（毫秒时间戳） */
  ranAt: number
  /** 触发的智能体 */
  agent: string
  /** 关联 Skill（可空） */
  skill?: string
  /** 调用来源（手动测试/聊天/任务编排等） */
  source: string
  /** 输入摘要（脱敏后） */
  inputSummary: string
  /** 执行结果摘要（脱敏后） */
  result: string
  /** 运行状态 */
  status: 'success' | 'failed' | 'rejected' | 'awaiting' | 'canceled' | 'timeout'
  /** 风险等级快照 */
  riskLevel?: ToolRiskLevel
  /** 耗时（毫秒） */
  durationMs: number
  /** 操作人 */
  operator?: string
}

/** 配置变更审计类型（工具与安全策略共用） */
export type ChangeLogType =
  | 'create'
  | 'edit'
  | 'toggle'
  | 'permission'
  | 'risk'
  | 'delete'
  | 'restore'
  | 'policy'

/** 工具配置变更审计（存 IndexedDB） */
export interface ToolChangeLog {
  id: string
  /** 所属工具 ID（安全策略变更用固定值 '__policy__'） */
  toolId: string
  type: ChangeLogType
  /** 变更摘要 */
  summary: string
  /** 来源（人工/系统） */
  source: string
  /** 操作人 */
  operator: string
  /** 变更时间（毫秒时间戳） */
  createdAt: number
  /** 变更前摘要（可空） */
  diffFrom?: string
  /** 变更后摘要（可空） */
  diffTo?: string
}

/**
 * 工具完整配置（管理台使用）
 *
 * 以工具 name 关联运行时 Tool；builtin+registered 标记代码里真实存在的工具（关键字段只读、不可删）。
 * 存 chrome.storage.local（键 ag_tools）。运行日志/审计走 IndexedDB。
 */
export interface ToolConfig {
  id: string
  /** 展示名（= 运行时工具 name） */
  name: string
  /** 工具标识（唯一，用于引用；真实工具通常等于 name） */
  code: string
  description: string
  category: ToolCategory
  status: ToolStatus
  /** 是否启用（与 status 联动） */
  enabled: boolean
  riskLevel: ToolRiskLevel
  version: string
  /** 图标（emoji 或简短标识） */
  icon?: string
  /** 是否代码定义的真实工具（关键字段只读、不可删） */
  builtin?: boolean
  /** 当前是否在运行时注册表/编排工具表中真实存在 */
  registered?: boolean
  protocol?: ToolProtocol
  /** CLI 命令或执行入口 */
  command?: string
  /** API 地址 */
  apiUrl?: string
  /** 请求方法 */
  method?: string
  /** 工作目录 */
  workDirectory?: string
  /** 输入参数 Schema */
  inputSchema?: JSONSchema
  /** 输出参数 Schema */
  outputSchema?: JSONSchema
  permissions: ToolPermissionConfig
  runtime: ToolRuntimeConfig
  /** 今日调用次数（由日志聚合，展示用） */
  invocationCountToday?: number
  /** 最近运行时间（ISO 字符串） */
  lastRunAt?: string
  /** 历史版本列表 */
  versions?: ToolVersion[]
  createdAt?: string
  createdBy?: string
  updatedAt?: string
  updatedBy?: string
}

// ============ 全局安全策略 ============

/**
 * 全局安全策略（存 chrome.storage.local，键 ag_security_policy）
 *
 * 工具权限不得突破本策略：风险门禁、命令黑名单、目录/域名白名单等以此为单一事实源。
 * 收敛此前分散的守卫（isDangerousAction / scanDangerousCommand / Preferences.confirmDangerousActions）。
 */
export interface SecurityPolicy {
  /** ≤此等级免审批（默认 L2） */
  autoApproveMaxRisk: ToolRiskLevel
  /** ≥此等级禁止自动执行（默认 L4） */
  forbidAutoExecuteFrom: ToolRiskLevel
  /** ≥此等级需二次确认（默认 L3） */
  requireConfirmFrom: ToolRiskLevel
  /** 禁止命令模式（字符串，忽略大小写子串匹配） */
  commandBlocklist: string[]
  /** 文件工具全局可写目录白名单（空=不额外限制） */
  allowedDirectories: string[]
  /** 浏览器/API 工具全局域名白名单（空=不额外限制） */
  allowedDomains: string[]
  /** 危险动作执行前需确认（迁移自 Preferences.confirmDangerousActions） */
  confirmDangerousActions: boolean
  /** 日志脱敏 */
  maskSecretsInLogs: boolean
  /** 工具权限超出全局策略时强制停用 */
  blockToolsExceedingPolicy: boolean
  updatedAt?: string
  updatedBy?: string
}

// ============ 安全策略（多策略 CRUD，与上方全局 SecurityPolicy 基线并存） ============

/** 策略分类（参考图左侧五类） */
export type SecurityPolicyCategory =
  | 'access_control' // 访问控制
  | 'data_protection' // 数据保护
  | 'content_security' // 内容安全
  | 'session_security' // 会话安全
  | 'behavior_audit' // 行为审计

/** 策略状态 */
export type SecurityPolicyStatus =
  | 'enabled' // 启用中
  | 'partially_enabled' // 部分启用
  | 'disabled' // 已停用
  | 'error' // 异常
  | 'pending_approval' // 待审批

/** 策略风险等级（复用工具风险等级刻度 L0…L5） */
export type SecurityRiskLevel = ToolRiskLevel

/** 策略执行动作 */
export type SecurityPolicyAction =
  | 'allow' // 直接允许
  | 'allow_and_log' // 允许但记录
  | 'confirm' // 要求二次确认
  | 'approve' // 要求人工审批
  | 'mask' // 自动脱敏后允许
  | 'readonly' // 降级为只读
  | 'rate_limit' // 限制调用次数
  | 'restrict_scope' // 限制资源范围
  | 'deny' // 阻止执行
  | 'sandbox' // 隔离执行
  | 'alert' // 触发告警
  | 'terminate_session' // 终止会话

/**
 * 策略适用范围。
 * toolIds/skillIds/mcpServerIds/agentIds/domains/directories 为有真实数据源的域（运行时可强制）；
 * userIds/roleIds/departmentIds/projectIds/dataSourceIds/apiIds 当前为配置项（无 RBAC 基础设施，运行时暂不强制）。
 */
export interface SecurityPolicyScope {
  userIds: string[]
  roleIds: string[]
  departmentIds: string[]
  projectIds: string[]
  agentIds: string[]
  skillIds: string[]
  toolIds: string[]
  mcpServerIds: string[]
  dataSourceIds: string[]
  directories: string[]
  domains: string[]
  apiIds: string[]
}

/** 单条规则条件（结构化，非脚本；禁止 eval） */
export interface SecurityPolicyCondition {
  id: string
  field: string
  operator: string
  value: unknown
  logic?: 'AND' | 'OR' | 'NOT'
  /** 该条件当前是否已接入运行时强制（诚实标注用） */
  runtimeEnforced?: boolean
}

/** 审批规则 */
export interface SecurityPolicyApproval {
  required: boolean
  approverRoleIds: string[]
  approverUserIds: string[]
  timeoutSeconds?: number
  timeoutAction?: SecurityPolicyAction
  allowSelfApproval?: boolean
  requiredApproverCount?: number
  requireSecondConfirm?: boolean
  secondConfirmMessage?: string
}

/** 一条安全策略（多策略 CRUD 实体，存 IndexedDB securityPolicies） */
export interface SecurityPolicyRule {
  id: string
  name: string
  /** 唯一标识 */
  code: string
  description: string
  category: SecurityPolicyCategory
  /** 策略类型（角色权限/数据权限/工具权限/操作控制/访问控制…自由文本） */
  type: string
  status: SecurityPolicyStatus
  enabled: boolean
  riskLevel: SecurityRiskLevel
  /** 生效优先级：同 scope 内唯一，越小越先 */
  priority: number
  scope: SecurityPolicyScope
  conditions: SecurityPolicyCondition[]
  action: SecurityPolicyAction
  defaultAction?: SecurityPolicyAction
  rejectionMessage?: string
  approval: SecurityPolicyApproval
  effectiveAt?: string
  expiresAt?: string
  version: string
  /** 内置/系统基线策略，不可删除 */
  builtin?: boolean
  /** 是否已真实接入运行时强制（false=仅配置态） */
  runtimeEnforced?: boolean
  createdAt: string
  createdBy?: string
  updatedAt: string
  updatedBy?: string
}

/** 策略版本快照（版本记录页签用） */
export interface SecurityPolicyVersion {
  id: string
  policyId: string
  version: string
  summary: string
  operator: string
  createdAt: number
  /** 该版本的策略完整快照（恢复用） */
  snapshot: SecurityPolicyRule
}

// ============ 技能 ============

/** 技能所需上下文类型 */
export type SkillContext = 'none' | 'page' | 'selection'

/** 一个技能（内置或自定义，存 chrome.storage.local） */
export interface Skill {
  id: string
  name: string
  /** 图标（emoji 或简短标识） */
  icon: string
  /** 提示词模板，{{context}} 处注入上下文 */
  promptTemplate: string
  /** 触发时需附加的上下文 */
  context: SkillContext
  /** 是否内置（内置不可删，仅可改副本） */
  builtin: boolean
}

/** 命中并被注入 Planner 的剧本（仅展示所需字段），供 UI 在任务视图标注"参考剧本" */
export interface PlaybookHit {
  /** 剧本技能 ID */
  id: string
  /** 剧本技能名称 */
  name: string
  /** 图标（emoji 或简短标识） */
  icon: string
}

// ============ Skill 管理台（SkillConfig 为 Skill 的超集，运行时读到的旧字段不受影响） ============

/** 技能运行状态 */
export type SkillStatus = 'enabled' | 'disabled' | 'error'

/** 技能风险等级（L0 最低，L5 最高危） */
export type SkillRiskLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5'

/** 技能分类 */
export type SkillCategory =
  | 'query' // 查询类
  | 'generation' // 生成类
  | 'operation' // 操作类
  | 'cli' // CLI 操作类
  | 'decision' // 规则/决策类
  | 'workflow' // 工作流编排

/** 技能绑定的一项能力 */
export interface SkillCapability {
  id: string
  name: string
  type: 'cli' | 'api' | 'database' | 'browser' | 'file' | 'mcp' | 'workflow'
}

/** 技能触发规则 */
export interface SkillTriggerRule {
  /** 触发关键词 */
  keywords: string[]
  /** 排除关键词 */
  excludedKeywords: string[]
  /** 正则规则 */
  regexPatterns: string[]
  /** 意图类型 */
  intentType?: string
  /** 优先级（数值越大越优先） */
  priority: number
  /** 是否允许自动触发 */
  autoTrigger: boolean
  /** 触发后是否需要人工确认 */
  requireConfirmation: boolean
  /** 模型判定阈值（0~1） */
  confidenceThreshold?: number
}

/** 技能权限配置 */
export interface SkillPermissionConfig {
  /** 允许调用的工具 ID */
  requiredToolIds: string[]
  /** 允许调用的 MCP Server ID */
  requiredMcpServerIds: string[]
  /** 允许调用的 API ID */
  allowedApiIds: string[]
  /** 允许操作的页面域名 */
  allowedDomains: string[]
  /** 允许访问的文件目录 */
  allowedDirectories: string[]
  /** 可用角色 */
  allowedRoles: string[]
  /** 是否需要审批 */
  requireApproval: boolean
  /** 是否允许自动执行 */
  allowAutoExecute: boolean
}

/** 技能单次运行日志（存 IndexedDB） */
export interface SkillRunLog {
  id: string
  /** 所属技能 ID */
  skillId: string
  /** 执行时间（毫秒时间戳） */
  ranAt: number
  /** 触发的智能体 */
  agent: string
  /** 触发方式（如 手动/关键词/自动） */
  trigger: string
  /** 输入摘要（脱敏后） */
  inputSummary: string
  /** 执行结果摘要 */
  result: string
  /** 运行状态 */
  status: 'success' | 'failed' | 'rejected' | 'awaiting' | 'canceled' | 'timeout'
  /** 耗时（毫秒） */
  durationMs: number
  /** 操作人 */
  operator?: string
}

/** 技能一个历史版本条目 */
export interface SkillVersion {
  version: string
  /** 版本说明 */
  note: string
  /** 更新时间（ISO 字符串） */
  updatedAt: string
  /** 更新者 */
  updatedBy?: string
}

/**
 * 任务剧本正文（沉淀自成功任务的可复用经验）
 *
 * 挂在 workflow 类 SkillConfig.playbook 上：命中相似任务时把 intent/planSteps/actionHints
 * 作为「已验证思路」注入 Planner 规划前上下文，使其首轮即产出正确计划、省去多轮试错。
 * 只存泛化的思路模式（无 DOM 编号、无具体个例值），随命中统计自动升降权与精炼。
 */
export interface PlaybookBody {
  /** 泛化意图（如"在视频站搜索并播放指定视频"） */
  intent: string
  /** 高层计划步骤（泛化、无 DOM 编号） */
  planSteps: string[]
  /** 动作要点（如"搜索优先 input_text(submit:true)"） */
  actionHints: string[]
  /** 来源任务原文（脱敏，供审阅参考） */
  sourceExample?: string
  /** 累计命中次数 */
  hitTotal: number
  /** 命中且任务成功次数（成功率 = hitSuccess / hitTotal） */
  hitSuccess: number
  /** 最近命中时间（毫秒时间戳） */
  lastHitAt?: number
}

/**
 * 技能完整配置（管理台使用，是 Skill 的超集）
 *
 * 继承 Skill 的 id/name/icon/promptTemplate/context/builtin，保证侧边栏运行时消费方零破坏；
 * 新增管理维度字段（分类/状态/风险/能力/触发/权限/版本/运行统计等）。存 chrome.storage.local（键 ag_skills）。
 */
export interface SkillConfig extends Skill {
  /** 技能标识（唯一，英文/短横线，用于命令与引用） */
  code: string
  /** 技能描述 */
  description: string
  /** 分类 */
  category: SkillCategory
  /** 运行状态 */
  status: SkillStatus
  /** 是否启用（与 status 联动：启用=enabled，停用=disabled） */
  enabled: boolean
  /** 风险等级 */
  riskLevel: SkillRiskLevel
  /** 当前版本（如 v1.2.0） */
  version: string
  /** 绑定能力 */
  capabilities: SkillCapability[]
  /** CLI 命令或执行入口 */
  command?: string
  /** 工作目录 */
  workDirectory?: string
  /** 触发规则 */
  triggerRules: SkillTriggerRule
  /** 权限配置 */
  permissions: SkillPermissionConfig
  /** 适用智能体 ID 列表 */
  applicableAgentIds: string[]
  /** 超时时间（秒） */
  timeout: number
  /** 失败重试次数 */
  retryCount: number
  /** 输入参数 Schema */
  inputSchema?: Record<string, unknown>
  /** 输出参数 Schema */
  outputSchema?: Record<string, unknown>
  /** 历史版本列表 */
  versions: SkillVersion[]
  /** 最近运行时间（ISO 字符串） */
  lastRunAt?: string
  /** 近 7 日调用次数 */
  invocationCount7d: number
  /** 近 7 日成功次数 */
  successCount7d: number
  /** 近 7 日失败次数 */
  failureCount7d: number
  /** 创建者 */
  createdBy?: string
  /** 创建时间（ISO 字符串） */
  createdAt?: string
  /** 更新者 */
  updatedBy?: string
  /** 更新时间（ISO 字符串） */
  updatedAt?: string
  /** 任务剧本正文（存在即表示这是沉淀自成功任务的 workflow 类剧本技能） */
  playbook?: PlaybookBody
  /**
   * 来源（由 compileSkill 从文件包 source 透出，供管理台来源页签筛选）。
   * 运行时消费方不依赖此字段；缺省视为 'installed'。
   */
  source?: SkillSource
  /** 远程版本（source==='hub' 时记录，供"待更新"比对；由文件包透出） */
  remoteVersion?: string
}

// ============ Skill 文件包模型（磁盘事实源 + IndexedDB 运行时镜像） ============

/**
 * 技能来源
 * - installed：用户在本地创建/安装的技能
 * - builtin：内置只读技能
 * - imported：ZIP 导入
 * - hub：从远程 HUB（GitHub 仓库等）拉取
 */
export type SkillSource = 'installed' | 'builtin' | 'imported' | 'hub'

/**
 * 技能包内单个文件
 *
 * 文本文件存 content；二进制文件（binary=true）content 为 base64，或仅存磁盘、镜像记引用（见存储策略）。
 * path 为包内相对路径（如 'SKILL.md'、'references/api.md'、'scripts/run.py'）。
 */
export interface SkillFile {
  /** 包内相对路径（POSIX 风格，'/' 分隔），如 'references/api.md' */
  path: string
  /** 文件内容（文本原文；二进制为 base64） */
  content: string
  /** 字节大小 */
  size: number
  /** 是否二进制（true 时 content 为 base64） */
  binary?: boolean
}

/**
 * 技能文件包（管理台与磁盘/镜像的存储单元，SKILL.md 为唯一事实源）
 *
 * 运行时不直接消费本结构：经 compileSkill(pkg) → SkillConfig 供侧边栏命令、聊天、剧本注入使用（零回归）。
 * code = 磁盘上的目录名，全局唯一。
 */
export interface SkillPackage {
  /** 技能标识（= 目录名，唯一，英文/短横线） */
  code: string
  /**
   * 稳定的运行时 id（迁移自旧 SkillConfig.id，或内置技能 id）。
   * 编译为运行时 SkillConfig 时用它保证命令注册键不漂移；缺省回退 code。
   */
  id?: string
  /** 包内文件列表（至少含 SKILL.md） */
  files: SkillFile[]
  /** 来源 */
  source: SkillSource
  /** 最后更新时间（ISO 字符串；用于并发冲突比对与磁盘/镜像同步） */
  updatedAt: string
  /** 远程版本（source==='hub' 时记录，供"待更新"比对） */
  remoteVersion?: string
  /** HUB 来源标识（如 GitHub 仓库地址 + 子目录），便于更新与溯源 */
  hubRef?: string
}

/**
 * 从 SKILL.md 解析出的 front-matter 元数据（compileSkill 的中间产物）
 *
 * 仅约定字段被识别；未知字段透传保留在 extra 中，序列化时写回，避免用户自定义元数据丢失。
 */
export interface SkillFrontMatter {
  name?: string
  code?: string
  icon?: string
  description?: string
  category?: SkillCategory
  riskLevel?: SkillRiskLevel
  version?: string
  context?: SkillContext
  enabled?: boolean
  /** 适用智能体 ID（front-matter 里写 applicableAgents） */
  applicableAgents?: string[]
  /** 触发关键词（front-matter 里写 triggerKeywords） */
  triggerKeywords?: string[]
  command?: string
  /** 未识别的自定义字段，序列化时原样写回 */
  extra?: Record<string, string>
}

/** 待确认剧本状态：待确认 / 已启用 / 已忽略 */
export type PendingPlaybookStatus = 'pending' | 'confirmed' | 'ignored'

/**
 * 待确认剧本（成功任务自动捕获的剧本草稿，存 IndexedDB）
 *
 * 与正式技能列表隔离：task-done 后由 capture 抽取入库，用户在 Skills 管理台审阅
 * 意图/触发词/计划步骤后启用（落为 workflow 类 SkillConfig）或忽略，不污染技能列表。
 */
export interface PendingPlaybook {
  id: string
  /** 泛化意图（同时作为建议技能名的基础） */
  intent: string
  /** 高层计划步骤（泛化） */
  planSteps: string[]
  /** 动作要点 */
  actionHints: string[]
  /** 建议的触发关键词（供匹配用，用户可编辑） */
  keywords: string[]
  /** 来源任务原文（脱敏，供审阅参考） */
  sourceExample?: string
  /** 来源任务 ID */
  sourceTaskId?: string
  /** 状态 */
  status: PendingPlaybookStatus
  /** 累计被同类成功任务命中的次数（首次捕获为 1，每次去重合并 +1）；达阈值自动启用。旧数据缺省视为 1 */
  hitCount?: number
  createdAt: number
}

// ============ 记忆 ============

/** 一条长期记忆条目（存 chrome.storage.local） */
export interface MemoryItem {
  id: string
  /** 记忆内容（如"用户偏好中文简洁回答"） */
  content: string
  /** 标签，便于检索 */
  tags: string[]
  /** 来源会话 ID */
  sourceThreadId?: string
  createdAt: number
}

// ============ 记忆中心（文件级记忆） ============
//
// 与上面的 MemoryItem（扁平偏好条目，服务侧边栏抽取/注入热路径）并行的新体系：
// 以「记忆文件」为单位，含版本、权限、关联、修改记录、命中日志。存储见 store/settings.ts
// （文件元数据，键 ag_memory_files）与 db.ts（版本/日志等大体量数据，IndexedDB v4）。

/** 记忆文件类型：内置身份/用户/项目/技能/工具，或用户自定义 */
export type MemoryFileType = 'soul' | 'user' | 'project' | 'skill' | 'tool' | 'custom'

/** 记忆风险等级（与技能同构：L0 最低 … L5 最高） */
export type MemoryRiskLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5'

/** 记忆敏感级：公开 / 内部 / 机密 / 受限 */
export type MemorySensitivity = 'public' | 'internal' | 'confidential' | 'restricted'

/** 记忆版本来源：人工编辑 / 模型建议接受 / 种子初始 / 版本恢复 */
export type MemoryVersionSource = 'manual' | 'suggestion' | 'seed' | 'restore'

/** 记忆关联类型：相关 / 依赖 / 冲突 / 引用 */
export type MemoryRelationType = 'related' | 'depends' | 'conflict' | 'reference'

/** 待确认记忆来源：会话抽取 / 模型建议 / 手动录入 */
export type PendingMemorySource = 'extract' | 'suggestion' | 'manual'

/** 待确认记忆状态：待确认 / 已确认 / 已忽略 */
export type PendingMemoryStatus = 'pending' | 'confirmed' | 'ignored'

/** 修改记录类型：创建 / 编辑 / 版本恢复 / 启停 / 权限变更 / 关联变更 / 删除 */
export type MemoryChangeType =
  | 'create'
  | 'edit'
  | 'restore'
  | 'toggle'
  | 'permission'
  | 'relation'
  | 'delete'

/** 模型建议类型：新增记忆 / 更新片段 / 删除过时 / 修正冲突 */
export type MemorySuggestionType = 'add' | 'update' | 'remove' | 'resolve-conflict'

/**
 * 记忆文件权限配置（落库；「与全局安全策略联动」为后续，当前为文件级策略预置）
 */
export interface MemoryPermission {
  /** 可读取该记忆的角色 ID（当前用智能体角色占位：planner/navigator/validator） */
  readableRoleIds: string[]
  /** 可编辑该记忆的角色 ID */
  editableRoleIds: string[]
  /** 允许读写该记忆的智能体 ID */
  agentIds: string[]
  /** 适用项目 ID（当前项目系统为占位，先存枚举） */
  projectIds: string[]
  /** 关联技能 ID（该记忆对哪些技能可见） */
  skillIds: string[]
  /** 是否允许模型读取（注入上下文） */
  allowModelRead: boolean
  /** 是否允许模型写入（自动更新/建议直接落库） */
  allowModelWrite: boolean
  /** 模型写入前是否需人工确认 */
  requireConfirmation: boolean
  /** 是否允许导出 */
  allowExport: boolean
  /** 是否允许云端模型访问（敏感数据可禁止上云） */
  allowCloudModel: boolean
  /** 是否记录命中日志（用于命中率统计） */
  recordHitLogs: boolean
}

/** 一个记忆文件的历史版本（存 IndexedDB） */
export interface MemoryVersion {
  id: string
  /** 所属文件 ID */
  fileId: string
  /** 版本号（如 v1.3.0） */
  version: string
  /** 该版本的完整内容（Markdown） */
  content: string
  /** 变更说明 */
  changeSummary?: string
  /** 版本来源 */
  source: MemoryVersionSource
  createdAt: number
  /** 创建人（人工/模型/系统） */
  createdBy?: string
}

/** 一个记忆文件（元数据存 chrome.storage.local，键 ag_memory_files） */
export interface MemoryFile {
  id: string
  /** 文件名（含扩展名，如 soul.md；唯一） */
  name: string
  /** 一句话说明 */
  description: string
  /** 文件类型 */
  type: MemoryFileType
  /** 当前内容（Markdown；恒等于 currentVersion 对应版本的 content，冗余存便于快速读） */
  content: string
  /** 是否启用（停用后不参与注入检索） */
  enabled: boolean
  /** 当前版本号 */
  currentVersion: string
  /** 风险等级 */
  riskLevel: MemoryRiskLevel
  /** 敏感级 */
  sensitivity: MemorySensitivity
  /** 权限配置 */
  permissions: MemoryPermission
  /** 关联记忆文件 ID 列表（关系明细见 MemoryRelation） */
  relatedMemoryIds: string[]
  /** 保留期（天）；空表示永久保留 */
  retentionDays?: number
  /** 命中次数（注入检索被采用次数；由命中日志聚合，冗余缓存） */
  hitCount?: number
  /** 检索次数（参与检索的总次数） */
  retrievalCount?: number
  /** 是否系统内置（如 soul.md，限制删除/停用） */
  builtin?: boolean
  createdAt: number
  createdBy?: string
  updatedAt: number
  updatedBy?: string
}

/** 两个记忆文件间的关联关系（存 chrome.storage.local，随文件一起） */
export interface MemoryRelation {
  id: string
  /** 源记忆文件 ID */
  sourceMemoryId: string
  /** 目标记忆文件 ID */
  targetMemoryId: string
  /** 关联类型 */
  relationType: MemoryRelationType
  /** 关联强度 0~1（可选，用于展示与排序） */
  strength?: number
  /** 是否启用该关联 */
  enabled: boolean
  createdAt: number
  createdBy?: string
}

/** 一条待确认记忆（存 IndexedDB） */
export interface PendingMemory {
  id: string
  /** 标题（简短） */
  title: string
  /** 完整内容 */
  content: string
  /** 摘要（列表展示用） */
  summary: string
  /** 来源 */
  sourceType: PendingMemorySource
  /** 来源 ID（会话 ID / 建议 ID 等） */
  sourceId?: string
  /** 建议写入的目标文件 ID */
  targetFileId?: string
  /** 建议写入的目标区块（Markdown 小节标题） */
  targetSection?: string
  /** 风险等级 */
  riskLevel: MemoryRiskLevel
  /** 状态 */
  status: PendingMemoryStatus
  createdAt: number
  createdBy?: string
}

/** 一条记忆修改记录（审计用，存 IndexedDB） */
export interface MemoryChangeLog {
  id: string
  /** 所属文件 ID */
  fileId: string
  /** 关联版本号（如有） */
  version?: string
  /** 变更类型 */
  type: MemoryChangeType
  /** 变更摘要 */
  summary: string
  /** 来源（人工/模型/系统/建议） */
  source: string
  /** 操作者 */
  operator: string
  createdAt: number
  /** diff 前版本号（版本恢复/编辑时） */
  diffFrom?: string
  /** diff 后版本号 */
  diffTo?: string
}

/** 一条记忆命中日志（命中率统计用，存 IndexedDB） */
export interface MemoryHitLog {
  id: string
  /** 命中的文件 ID */
  fileId: string
  /** 触发检索的智能体 */
  agent: string
  /** 查询摘要 */
  querySummary: string
  /** 相似度/相关度 0~1（关键词命中归一化） */
  similarity: number
  /** 是否被采用注入 */
  adopted: boolean
  createdAt: number
  /** 检索耗时（毫秒） */
  durationMs: number
}

/** 一条模型对记忆的改写建议（懒加载生成，默认不落库，须确认） */
export interface MemorySuggestion {
  id: string
  /** 目标文件 ID */
  fileId: string
  /** 建议类型 */
  type: MemorySuggestionType
  /** 建议摘要 */
  summary: string
  /** 关联的原文片段（update/remove 时） */
  originalSnippet?: string
  /** 建议写入/替换的内容 */
  suggestedContent: string
  /** 风险等级 */
  riskLevel: MemoryRiskLevel
  createdAt: number
}

// ============ MCP ============

/** 一个远程 MCP Server 配置（存 chrome.storage.local） */
export interface McpServerConfig {
  id: string
  name: string
  /** HTTP/SSE 端点 URL */
  url: string
  /** 附加请求头（如鉴权），仅存本地 */
  headers: Record<string, string>
  /** 是否启用 */
  enabled: boolean
}

// ============ 偏好 ============

/** 按智能体分配的模型（值为 ModelConfig.id，null 表示回退当前默认模型） */
export interface AgentModelMap {
  /** 规划智能体所用模型 */
  planner: string | null
  /** 执行智能体所用模型 */
  navigator: string | null
  /** 校验智能体所用模型 */
  validator: string | null
}

/** 用户偏好（存 chrome.storage.local） */
export interface Preferences {
  /** 当前选中的模型配置 ID */
  activeModelId: string | null
  /** 是否自动抽取长期记忆 */
  autoExtractMemory: boolean
  /** 主题：跟随系统 / 浅色 / 深色 */
  theme: 'system' | 'light' | 'dark'
  /** 按智能体分配模型 */
  agentModels: AgentModelMap
  /** 单个任务允许的最大执行步数 */
  maxSteps: number
  /** 危险动作（提交/下单/删除等）执行前是否需要用户确认 */
  confirmDangerousActions: boolean
  /** 网页划词解释：选中文本后是否显示「解释」浮标 */
  explainOnSelection: boolean
  /** 侧边栏底部所选模型来源（本地 / 云端） */
  modelSource: ModelSource
  /** 侧边栏底部所选项目 ID（暂为占位，待后端项目系统接入） */
  selectedProjectId: string | null
  /** 侧边栏是否固定（图钉状态） */
  sidebarPinned: boolean
}

// ============ 浏览器状态与动作 ============

/** 一个可交互元素（注入脚本识别并编号） */
export interface InteractiveElement {
  /** 单步内有效的元素编号 */
  index: number
  /** 标签名（小写，如 a/button/input） */
  tag: string
  /** 可见文本或可访问名（截断） */
  text: string
  /** 元素类型（如 button/link/text/checkbox） */
  type: string
}

/** 一个标签页的精简信息 */
export interface TabInfo {
  id: number
  url: string
  title: string
  active: boolean
}

/** 浏览器状态快照（供智能体决策） */
export interface BrowserState {
  /** 当前活动标签页 URL */
  url: string
  /** 当前活动标签页标题 */
  title: string
  /** 打开的标签页列表 */
  tabs: TabInfo[]
  /** 当前页可交互元素表 */
  elements: InteractiveElement[]
}

/** 智能体决定执行的一个浏览器动作 */
export interface AgentAction {
  /** 动作名（与浏览器动作工具名一致，如 click/input_text/navigate） */
  name: string
  /** 动作参数 */
  params: Record<string, unknown>
}

// ============ 智能体任务 ============

/** 智能体角色 */
export type AgentRole = 'planner' | 'navigator' | 'validator'

/** 执行步骤状态 */
export type StepStatus = 'running' | 'success' | 'error'

/** 任务状态 */
export type TaskStatus = 'running' | 'paused' | 'done' | 'failed'

/** 一个执行步骤（供过程视图渲染与持久化） */
export interface AgentStep {
  id: string
  /** 该步由哪个智能体产生 */
  agent: AgentRole
  /** 该智能体本步的思考/意图 */
  thinking: string
  /** 执行智能体本步执行的动作（如有） */
  action?: AgentAction
  /** 本步执行结果文本（如有） */
  result?: string
  /** 步骤状态 */
  status: StepStatus
  createdAt: number
}

/** 一个任务（一句话目标 + 其执行步骤） */
export interface Task {
  id: string
  /** 用户下达的任务原文 */
  prompt: string
  /** 任务状态 */
  status: TaskStatus
  /** 最终结果（完成时） */
  result?: string
  /** 所属会话 ID */
  threadId: string
  createdAt: number
  updatedAt: number
}

// ============ 运行日志（统一日志视图） ============
//
// 覆盖对话/模型/Skill/工具/MCP/记忆/安全/系统/错误 9 类日志。项目原本无统一日志存储：
// 一部分由执行热路径「轻量埋点」写入 IndexedDB runLogs（source='logged'），
// 一部分由既有 store（messages/skillLogs/memoryHitLogs/taskSteps）「只读聚合映射」而来
// （source='aggregated'）。两者合并后统一查询/过滤/分页。详见 core/log/runLogService.ts。

/** 日志分类 */
export type LogCategory =
  | 'conversation' // 对话
  | 'model' // 模型调用
  | 'skill' // Skill 调用
  | 'tool' // 工具执行
  | 'mcp' // MCP 调用
  | 'memory' // 记忆命中
  | 'security' // 安全策略
  | 'system' // 系统事件
  | 'error' // 错误

/** 日志级别 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

/** 执行状态 */
export type LogStatus =
  | 'running' // 执行中
  | 'success' // 成功
  | 'failed' // 失败
  | 'pending_approval' // 等待审批
  | 'rejected' // 已拒绝
  | 'cancelled' // 已取消
  | 'timeout' // 超时

/** 日志数据来源：埋点写入 or 由既有 store 聚合映射（便于区分与调试） */
export type RunLogSource = 'logged' | 'aggregated'

/**
 * 一条运行日志（统一视图）
 *
 * 埋点写入的落 IndexedDB runLogs（source='logged'）；聚合映射的为运行时构造（source='aggregated'）。
 * 所有摘要类字段在写入前已脱敏，展示/导出时再次过滤（见 core/util/redact.ts）。
 */
export interface RunLog {
  id: string
  /** 请求 ID（同一次对话/工具请求内多条日志共享，用于串联） */
  requestId?: string
  /** 追踪 ID（无分布式 trace 基础设施时，用会话/请求 ID 关联） */
  traceId?: string
  /** 父日志 ID（工具/子调用挂在对话轮次下，体现嵌套） */
  parentLogId?: string
  /** 会话 ID（对应 threadId） */
  sessionId?: string
  /** 项目 ID（项目系统为占位，能填则填） */
  projectId?: string
  /** 触发的智能体角色/ID */
  agentId?: string
  /** 智能体展示名 */
  agentName?: string
  /** 分类 */
  category: LogCategory
  /** 级别 */
  level: LogLevel
  /** 执行状态 */
  status: LogStatus
  /** 模块名（如 模型调用/工具执行/记忆检索） */
  module: string
  /** 内容摘要（表格主列，已脱敏） */
  summary: string
  /** 输入摘要（已脱敏） */
  inputSummary?: string
  /** 输出摘要（已脱敏） */
  outputSummary?: string
  /** 错误码 */
  errorCode?: string
  /** 错误信息（已脱敏） */
  errorMessage?: string
  /** 耗时（毫秒） */
  duration?: number
  /** 开始时间（毫秒时间戳） */
  startedAt: number
  /** 结束时间（毫秒时间戳） */
  endedAt?: number
  /** 关联模型配置 ID */
  modelId?: string
  /** 关联 Skill ID */
  skillId?: string
  /** 关联工具 ID/名 */
  toolId?: string
  /** 关联 MCP Server ID */
  mcpServerId?: string
  /** 关联记忆文件 ID 列表 */
  memoryFileIds?: string[]
  /** 关联审批 ID（审批模块未落地，预留） */
  approvalId?: string
  /** 结构化附加数据（脱敏后），如模型 provider、工具入参摘要、token 用量等 */
  metadata?: Record<string, unknown>
  /** 数据来源 */
  source: RunLogSource
  createdAt: number
}

/** 运行日志查询条件 */
export interface RunLogQuery {
  /** 关键词（匹配 summary/module/requestId/agentName） */
  keyword?: string
  /** 分类 */
  category?: LogCategory
  /** 级别 */
  level?: LogLevel
  /** 状态 */
  status?: LogStatus
  /** 模块名 */
  module?: string
  /** 智能体 */
  agentId?: string
  /** 项目 */
  projectId?: string
  /** 开始时间（毫秒时间戳，含） */
  startTime?: number
  /** 结束时间（毫秒时间戳，含） */
  endTime?: number
  /** 排序字段（当前仅按开始时间） */
  sortBy?: 'startedAt'
  /** 排序方向 */
  sortDir?: 'asc' | 'desc'
  /** 页码（从 1 起） */
  page: number
  /** 每页条数 */
  pageSize: number
}

/** 运行日志分页结果 */
export interface RunLogPageResult {
  list: RunLog[]
  total: number
  page: number
  pageSize: number
}

/** 运行日志顶部统计 */
export interface RunLogStats {
  /** 今日日志条数 */
  todayTotal: number
  /** 今日错误数 */
  todayErrors: number
  /** 平均响应时间（毫秒） */
  avgDurationMs: number
  /** 成功率 0~1 */
  successRate: number
  /** 日志保留天数（读安全策略配置，暂为默认） */
  retentionDays: number
}

/** 各分类日志数量（供左侧分类面板，动态计算） */
export interface RunLogCategoryCounts {
  conversation: number
  model: number
  skill: number
  tool: number
  mcp: number
  memory: number
  security: number
  system: number
  error: number
}

// ============ 知识库（本地文档 RAG） ============
//
// 用户导入的本地文档，分块后存 IndexedDB（v8：kbDocs 元数据 + kbChunks 分块）。
// v1 用关键词/全文检索（KbChunk.terms 预分词）；embedding 字段为向量升级预留。

/** 知识库文档的嵌入状态：未嵌入 / 处理中 / 已完成 */
export type KbEmbedStatus = 'none' | 'pending' | 'done'

/** 一篇知识库文档的元数据（正文分散在 KbChunk 中，不在此存全文） */
export interface KbDocument {
  id: string
  /** 文件名（含扩展名） */
  name: string
  /** MIME 或来源类型（如 text/markdown、text/plain） */
  mime: string
  /** 原文字节/字符规模（用于列表展示） */
  size: number
  /** 原文字符数 */
  charCount: number
  /** 分块数量 */
  chunkCount: number
  createdAt: number
  updatedAt: number
  /** 是否参与检索（用户可在管理台停用） */
  enabled: boolean
  /** 嵌入状态（向量升级用；关键词检索恒为 'none'） */
  embedStatus: KbEmbedStatus
}

/** 知识库文档的一个分块 */
export interface KbChunk {
  id: string
  /** 所属文档 ID */
  docId: string
  /** 块序号（正文顺序，从 0 起） */
  seq: number
  /** 块正文 */
  text: string
  /** 预分词结果（关键词检索加速用） */
  terms?: string[]
  /** 向量嵌入（向量检索升级预留） */
  embedding?: number[]
  /** 生成 embedding 所用模型标识（预留） */
  embModel?: string
}

/** 检索命中的分块及其打分 */
export interface KbScoredChunk {
  chunk: KbChunk
  score: number
  /** 所属文档名（回灌时标注来源） */
  docName: string
}
