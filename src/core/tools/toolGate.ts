/**
 * 工具启停闸门（运行时）
 *
 * 「工具权限」管理台把每个工具的启停元数据存 chrome.storage.local（键 ag_tools）。
 * 智能体两条执行路径（聊天 registry / 任务编排 executor）都必须遵守停用状态，
 * 否则被停用的工具仍会下发给模型。
 *
 * 本模块维护一份「已停用工具名集合」的内存缓存，经 storage.onChanged 保持新鲜，
 * 并提供同步过滤函数供两条路径在下发工具前调用。
 *
 * 向后兼容：ag_tools 中无记录的真实工具默认视为启用（避免升级后工具集体消失）；
 * 仅当存在记录且 enabled===false 时才判为停用。
 */
import type { Tool, ToolRiskLevel, SecurityPolicy } from '../types'
import type { ToolDef } from '../llm'
import { catalogRiskOf } from './toolCatalog'
import { riskRank } from '../security/securityService'
import { defaultSecurityPolicy } from '../store/settings'
import { refreshPolicyRuntime, toolEscalation, recordPolicyHit } from '../security/policyRuntime'

/** ag_tools 存储键（与 store/settings.ts 的 KEYS.tools 一致） */
const TOOLS_KEY = 'ag_tools'
/** ag_security_policy 存储键 */
const POLICY_KEY = 'ag_security_policy'

/** 已停用的工具名集合（内存缓存，经 storage 同步） */
let disabledNames = new Set<string>()
/** 工具名 → 有效风险/权限（存储覆盖优先，回退 catalog 默认） */
let toolMetaByName = new Map<string, EffectiveToolMeta>()
/** 当前安全策略门槛（经 storage 同步；缺省用默认值） */
let policy: SecurityPolicy = defaultSecurityPolicy()
/** 是否已初始化（避免重复挂监听） */
let initialized = false

/** 工具的有效风险与确认/审批开关 + 运行限制（用于运行时门禁与执行护栏） */
interface EffectiveToolMeta {
  riskLevel: ToolRiskLevel
  requireApproval?: boolean
  requireConfirmation?: boolean
  /** 执行超时（秒，>0 生效；executeWithGuards 内部 *1000 转毫秒） */
  timeout?: number
  /** 失败重试次数（≥0） */
  retryCount?: number
}

/** 存储中一条工具元数据的最小形状（只读需要的字段） */
interface StoredToolMeta {
  name?: string
  code?: string
  enabled?: boolean
  riskLevel?: ToolRiskLevel
  permissions?: { requireApproval?: boolean; requireConfirmation?: boolean }
  runtime?: { timeout?: number; retryCount?: number }
}

/** 从一批存储元数据重建停用集合 + 有效风险/权限表 */
function rebuild(list: StoredToolMeta[]): void {
  const nextDisabled = new Set<string>()
  const nextMeta = new Map<string, EffectiveToolMeta>()
  for (const t of list) {
    if (t && t.enabled === false) {
      // name 与 code 都登记，兼容按任一键关联的调用方
      if (t.name) nextDisabled.add(t.name)
      if (t.code) nextDisabled.add(t.code)
    }
    if (t && t.name) {
      const meta: EffectiveToolMeta = {
        riskLevel: t.riskLevel ?? catalogRiskOf(t.name),
        requireApproval: t.permissions?.requireApproval,
        requireConfirmation: t.permissions?.requireConfirmation,
        timeout: t.runtime?.timeout,
        retryCount: t.runtime?.retryCount
      }
      nextMeta.set(t.name, meta)
      if (t.code && t.code !== t.name) nextMeta.set(t.code, meta)
    }
  }
  disabledNames = nextDisabled
  toolMetaByName = nextMeta
}

/**
 * 初始化闸门：读取一次 ag_tools 并订阅其变更（幂等，多次调用只生效一次）
 *
 * 在侧边栏与 background 各调用一次即可；无 chrome.storage 的环境（测试）静默跳过。
 */
export async function initToolGate(): Promise<void> {
  if (initialized) return
  initialized = true
  try {
    const r = await chrome.storage?.local?.get?.([TOOLS_KEY, POLICY_KEY])
    const stored = r?.[TOOLS_KEY]
    if (Array.isArray(stored)) rebuild(stored as StoredToolMeta[])
    const storedPolicy = r?.[POLICY_KEY]
    if (storedPolicy) policy = { ...defaultSecurityPolicy(), ...(storedPolicy as Partial<SecurityPolicy>) }
    // 编译多策略运行时收紧缓存（best-effort，失败不影响基线门禁）
    await refreshPolicyRuntime().catch(() => undefined)
    chrome.storage?.onChanged?.addListener?.((changes, area) => {
      if (area !== 'local') return
      if (changes[TOOLS_KEY]) {
        const val = changes[TOOLS_KEY].newValue
        rebuild(Array.isArray(val) ? (val as StoredToolMeta[]) : [])
      }
      if (changes[POLICY_KEY]) {
        const val = changes[POLICY_KEY].newValue
        policy = { ...defaultSecurityPolicy(), ...((val as Partial<SecurityPolicy>) ?? {}) }
      }
    })
  } catch {
    // 无 runtime/storage（测试环境）时静默，默认全部启用、默认策略
  }
}

/**
 * 测试专用：直接注入闸门缓存（生产代码请勿调用）
 *
 * 闸门状态本由 chrome.storage 驱动，测试环境无 storage 无法覆盖真实数值路径（超时/重试/门禁），
 * 故提供此显式注入口，仅用于单元测试。
 * @param tools 存储形状的工具元数据
 * @param p 局部安全策略覆盖
 */
export function __setGateForTest(tools: StoredToolMeta[], p?: Partial<SecurityPolicy>): void {
  rebuild(tools)
  policy = { ...defaultSecurityPolicy(), ...(p ?? {}) }
}

/** 运行时门禁判定结果 */
export interface GateDecision {
  /** 是否需要人工审批（达到审批门槛或工具显式要求） */
  needsApproval: boolean
  /** 是否需要二次确认（达到确认门槛或工具显式要求） */
  needsConfirmation: boolean
  /** 工具有效风险等级 */
  riskLevel: ToolRiskLevel
}

/**
 * 判定某工具执行前的门禁要求（同步，供两条执行路径调用）
 *
 * 以「工具有效风险等级 + 全局安全策略门槛」为准，叠加工具自身的 requireApproval/requireConfirmation 开关。
 * 缓存缺失（无 storage 记录）时按 catalog 默认风险 + 默认策略判定。
 * @param name 工具名
 */
export function gateDecision(name: string): GateDecision {
  const meta = toolMetaByName.get(name)
  const riskLevel = meta?.riskLevel ?? catalogRiskOf(name)
  const rank = riskRank(riskLevel)
  const baseApproval = Boolean(meta?.requireApproval) || rank > riskRank(policy.autoApproveMaxRisk)
  const baseConfirm =
    baseApproval || Boolean(meta?.requireConfirmation) || rank >= riskRank(policy.requireConfirmFrom)
  // 叠加多策略运行时收紧（additive-only：只增审批/确认要求，绝不放松基线判定）
  const esc = toolEscalation(name)
  const needsApproval = baseApproval || esc.needsApproval
  const needsConfirmation = needsApproval || baseConfirm || esc.needsConfirmation
  // 策略命中时记录（fire-and-forget，使命中日志/今日拦截成为真实数据）。
  // 按 per-policy 动作分别归因：每条策略记它自己施加的要求，不受同工具其它策略串档。
  // gateDecision 每次工具执行判定调用一次（filterToolDefs/isToolEnabled 不经此，故不会下发前误记）。
  for (const e of esc.entries) void recordPolicyHit(e.policyId, name, e.action)
  return { needsApproval, needsConfirmation, riskLevel }
}

/** 某工具的执行护栏配置（超时/重试；未配置返回 undefined 字段） */
export function gateRuntime(name: string): { timeout?: number; retryCount?: number } {
  const meta = toolMetaByName.get(name)
  return { timeout: meta?.timeout, retryCount: meta?.retryCount }
}

/**
 * 目标 URL 是否被全局域名白名单允许（白名单为空表示不限制）
 *
 * 供 navigate/open_tab 执行前校验。匹配规则：hostname 精确等于白名单项，
 * 或为其子域（endsWith '.'+域名）。URL 无法解析时视为不允许（保守）。
 * @param url 目标网址
 */
export function isNavigationAllowed(url: string): { allowed: boolean; reason?: string } {
  const list = policy.allowedDomains
  if (!list || list.length === 0) return { allowed: true }
  let host = ''
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return { allowed: false, reason: `无法解析目标网址：${url}` }
  }
  const ok = list.some((d) => {
    const dom = d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    return dom && (host === dom || host.endsWith(`.${dom}`))
  })
  return ok ? { allowed: true } : { allowed: false, reason: `目标域名「${host}」不在全局白名单内` }
}

/**
 * 某工具是否启用（默认启用，仅显式停用的返回 false）
 * @param name 工具名或标识
 */
export function isToolEnabled(name: string): boolean {
  return !disabledNames.has(name)
}

/** 过滤工具定义列表（下发模型前用），剔除已停用的 */
export function filterToolDefs(defs: ToolDef[]): ToolDef[] {
  if (disabledNames.size === 0) return defs
  return defs.filter((d) => isToolEnabled(d.name))
}

/** 过滤工具实例列表，剔除已停用的 */
export function filterTools(tools: Tool[]): Tool[] {
  if (disabledNames.size === 0) return tools
  return tools.filter((t) => isToolEnabled(t.name))
}
