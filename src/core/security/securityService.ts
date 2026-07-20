/**
 * 全局安全策略服务层
 *
 * 收敛风险门禁、命令黑名单、目录/域名白名单等安全约束，作为工具权限与运行时的单一事实源。
 * 组件不直接读写 ag_security_policy，统一走这里。变更写审计（复用 toolChangeLogs，toolId='__policy__'）。
 */
import type { SecurityPolicy, ToolConfig, ToolRiskLevel, ChangeLogType } from '../types'
import { getSecurityPolicy, saveSecurityPolicy } from '../store/settings'
import { putToolChangeLog } from '../store/db'
import { newId } from '../util/id'

/** 安全策略审计在 toolChangeLogs 中的固定 toolId */
export const POLICY_LOG_ID = '__policy__'

/** 风险等级序数（L0=0 … L5=5），便于比较 */
export function riskRank(level: ToolRiskLevel): number {
  return Number(level.slice(1))
}

/** 读取全局安全策略 */
export function getPolicy(): Promise<SecurityPolicy> {
  return getSecurityPolicy()
}

/**
 * 更新全局安全策略并写审计
 * @param patch 局部字段
 * @param summary 审计摘要
 */
export async function updatePolicy(patch: Partial<SecurityPolicy>, summary: string): Promise<SecurityPolicy> {
  await saveSecurityPolicy(patch)
  const next = await getSecurityPolicy()
  await appendPolicyLog('policy', summary)
  notifyPolicyUpdated()
  return next
}

/**
 * 追加一条安全策略变更审计（best-effort，失败静默不阻断主写）
 * @param type 变更类型
 * @param summary 摘要
 */
export async function appendPolicyLog(type: ChangeLogType, summary: string): Promise<void> {
  await putToolChangeLog({
    id: newId(),
    toolId: POLICY_LOG_ID,
    type,
    summary,
    source: '人工',
    operator: 'admin',
    createdAt: Date.now()
  }).catch((e) => console.warn('[AG] 写入安全策略审计失败', e))
}

/** 通知运行时安全策略已变化（best-effort，SW 侧预留处理） */
export function notifyPolicyUpdated(): void {
  try {
    chrome.runtime?.sendMessage?.({ type: 'SECURITY_POLICY_UPDATED', payload: {} }).catch(() => undefined)
  } catch {
    // 无 runtime（测试环境）时静默
  }
}

// ============ 校验 API（工具页与运行时共用） ============

/** 命令黑名单检查结果 */
export interface CommandCheck {
  blocked: boolean
  /** 命中的黑名单模式（未命中为空） */
  pattern?: string
}

/** 正则元字符转义 */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 判断命令是否命中单条黑名单模式（忽略大小写）
 *
 * 为避免误报（如 'sudo' 命中 'pseudo'），当模式两端为单词字符时加词边界 \b，
 * 使其按整词/词组匹配；若模式以非单词字符起止（如 ':(){:|:&};:'），退回子串匹配。
 * @param command 已小写的命令文本
 * @param pattern 黑名单模式
 */
function matchesBlocklistPattern(command: string, pattern: string): boolean {
  const pat = pattern.toLowerCase()
  const left = /\w/.test(pat[0]) ? '\\b' : ''
  const right = /\w/.test(pat[pat.length - 1]) ? '\\b' : ''
  try {
    return new RegExp(`${left}${escapeRegExp(pat)}${right}`).test(command)
  } catch {
    // 极端模式构造正则失败时，退回子串匹配保证不漏判
    return command.includes(pat)
  }
}

/**
 * 检查命令文本是否命中黑名单（忽略大小写，整词/词组匹配）
 * @param command 命令文本
 * @param policy 已加载的策略（不传则内部加载）
 */
export async function checkCommand(command: string | undefined, policy?: SecurityPolicy): Promise<CommandCheck> {
  if (!command) return { blocked: false }
  const p = policy ?? (await getSecurityPolicy())
  const lower = command.toLowerCase()
  const hit = p.commandBlocklist.find((pat) => pat && matchesBlocklistPattern(lower, pat))
  return hit ? { blocked: true, pattern: hit } : { blocked: false }
}

/**
 * 评估一个工具是否越界（违反全局安全策略）
 *
 * 检查项：自动执行门禁、审批门禁、目录/域名白名单、命令黑名单。
 * 返回违规描述列表（空=合规）。工具页据此拒绝启用或强制停用。
 * @param tool 工具配置
 * @param policy 已加载的策略（不传则内部加载）
 */
export async function evaluateTool(
  tool: ToolConfig,
  policy?: SecurityPolicy
): Promise<{ violations: string[] }> {
  const p = policy ?? (await getSecurityPolicy())
  const violations: string[] = []
  const rank = riskRank(tool.riskLevel)

  // 高风险禁止自动执行
  if (tool.permissions.allowAutoExecute && rank >= riskRank(p.forbidAutoExecuteFrom)) {
    violations.push(`风险等级 ${tool.riskLevel} ≥ ${p.forbidAutoExecuteFrom}，全局策略禁止自动执行`)
  }
  // 达到审批门槛却未开启审批
  if (rank > riskRank(p.autoApproveMaxRisk) && !tool.permissions.requireApproval) {
    violations.push(`风险等级 ${tool.riskLevel} 超过免审批上限 ${p.autoApproveMaxRisk}，需开启审批`)
  }
  // 目录白名单：工具允许目录须是全局白名单子集（全局为空=不额外限制）
  if (p.allowedDirectories.length > 0) {
    const extra = tool.permissions.allowedDirectories.filter((d) => !p.allowedDirectories.includes(d))
    if (extra.length) violations.push(`允许目录超出全局白名单：${extra.join('、')}`)
  }
  // 域名白名单：同上
  if (p.allowedDomains.length > 0) {
    const extra = tool.permissions.allowedDomains.filter((d) => !p.allowedDomains.includes(d))
    if (extra.length) violations.push(`允许域名超出全局白名单：${extra.join('、')}`)
  }
  // 命令黑名单
  const cmd = await checkCommand(tool.command, p)
  if (cmd.blocked) violations.push(`执行命令命中全局黑名单模式「${cmd.pattern}」`)

  return { violations }
}

/**
 * 工具是否需要审批（依风险门禁 + 工具自身开关）
 * @param tool 工具配置
 * @param policy 已加载的策略（不传则内部加载）
 */
export async function requiresApproval(tool: ToolConfig, policy?: SecurityPolicy): Promise<boolean> {
  const p = policy ?? (await getSecurityPolicy())
  return tool.permissions.requireApproval || riskRank(tool.riskLevel) > riskRank(p.autoApproveMaxRisk)
}

/**
 * 工具是否需要二次确认（依风险门禁 + 工具自身开关）
 * @param tool 工具配置
 * @param policy 已加载的策略（不传则内部加载）
 */
export async function requiresConfirmation(tool: ToolConfig, policy?: SecurityPolicy): Promise<boolean> {
  const p = policy ?? (await getSecurityPolicy())
  return tool.permissions.requireConfirmation || riskRank(tool.riskLevel) >= riskRank(p.requireConfirmFrom)
}
