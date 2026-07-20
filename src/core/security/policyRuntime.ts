/**
 * 多策略运行时接入（决策 D1：可强制子集，additive-only）
 *
 * 与全局 SecurityPolicy 基线并存：本模块把「启用的多策略」中**可强制的子集**编译成一份
 * 内存缓存，供 toolGate 在基线判定之上**叠加收紧**（只增审批/确认要求，绝不放松），
 * 并在命中时记录 security 类运行日志（使"命中日志""今日拦截"成为真实数据）。
 *
 * 可强制子集（有真实数据源 + 现有能力）：
 * - 适用范围显式指定了工具的策略 → 按 action 收紧该工具门禁：
 *   deny/approve ⇒ 需审批；confirm ⇒ 需二次确认。
 * 其余（脱敏/限频/沙箱/角色范围等）无运行时基础设施，暂不在此强制（编辑器已诚实标注）。
 *
 * 空适用范围（未指定工具）的策略视为管理/基线层，不对单个工具做逐条收紧，避免过度拦截。
 */
import type { SecurityPolicyRule } from '../types'
import { listSecurityPolicies, getSecurityPolicyRule } from '../store/db'
import { getTools } from '../store/settings'
import { record } from '../log/runLogger'

/** 收紧到门禁的策略动作（仅这三种产生运行时门禁；deny 运行时降级为强审批） */
export type EscalationAction = 'deny' | 'approve' | 'confirm'

/** 命中某工具的单条策略条目（保留 per-policy 动作，供精确记录命中日志） */
export interface PolicyEscalationEntry {
  policyId: string
  action: EscalationAction
}

/** 单个工具的门禁收紧结果 */
export interface ToolEscalation {
  needsApproval: boolean
  needsConfirmation: boolean
  /** 命中该工具的策略条目（各自带 action，记日志时按 per-policy 动作归因，避免串档） */
  entries: PolicyEscalationEntry[]
}

/** 工具名 → 收紧要求（内存缓存，经 refresh 更新） */
let escalationByTool = new Map<string, ToolEscalation>()

/** 空收紧（无命中时返回，避免 null 判断） */
const EMPTY: ToolEscalation = { needsApproval: false, needsConfirmation: false, entries: [] }

/**
 * 从启用策略 + 工具清单重建收紧缓存。
 * 把策略 scope.toolIds（ToolConfig.id）解析为运行时工具名，按 per-policy action 归并；
 * 门禁布尔取并集（additive），但每条策略的原始动作保留在 entries 里供精确记录。
 * 解析不到工具名时回退用 id 作键（兼容运行时名等于 id 的工具；否则该条自然不会被按名命中）。
 */
function rebuild(policies: SecurityPolicyRule[], idToName: Map<string, string>): void {
  const next = new Map<string, ToolEscalation>()
  for (const p of policies) {
    if (!p.enabled) continue
    const ids = p.scope.toolIds
    if (!ids || ids.length === 0) continue // 空范围=管理/基线层，不逐工具收紧
    const action = escalationActionOf(p.action)
    if (!action) continue // 该动作不产生门禁收紧
    const approve = action === 'deny' || action === 'approve'
    for (const id of ids) {
      const key = idToName.get(id) ?? id
      const cur = next.get(key) ?? { needsApproval: false, needsConfirmation: false, entries: [] }
      cur.needsApproval = cur.needsApproval || approve
      cur.needsConfirmation = cur.needsConfirmation || approve || action === 'confirm'
      // 同策略对同工具只登记一次（去重，避免同工具多 id 解析到同名时重复记）
      if (!cur.entries.some((e) => e.policyId === p.id)) cur.entries.push({ policyId: p.id, action })
      next.set(key, cur)
    }
  }
  escalationByTool = next
}

/** 策略动作 → 门禁收紧动作（仅 deny/approve/confirm 产生门禁，其余返回 null） */
function escalationActionOf(action: SecurityPolicyRule['action']): EscalationAction | null {
  if (action === 'deny' || action === 'approve' || action === 'confirm') return action
  return null
}

/** 刷新序号：并发刷新时仅最后发起的一次可提交，防旧数据覆盖新数据 */
let refreshSeq = 0

/**
 * 刷新运行时缓存（读 IndexedDB 启用策略 + 工具清单）。
 * 在 initToolGate 后调用，并在 SECURITY_POLICY_UPDATED 时重调；失败静默保持旧缓存。
 * 并发守卫：以发起序号为准，读完后若已有更晚的刷新发起，则丢弃本次结果（避免乱序覆盖）。
 */
export async function refreshPolicyRuntime(): Promise<void> {
  const seq = ++refreshSeq
  try {
    const [policies, tools] = await Promise.all([
      listSecurityPolicies().catch(() => []),
      getTools().catch(() => [])
    ])
    if (seq !== refreshSeq) return // 已有更晚的刷新发起，丢弃本次旧数据
    const idToName = new Map<string, string>()
    for (const t of tools) idToName.set(t.id, t.name)
    rebuild(policies, idToName)
  } catch {
    // 保持旧缓存，不影响运行时
  }
}

/**
 * 查询某工具的策略收紧要求（同步，供 toolGate 叠加）。
 * @param name 工具名或标识
 */
export function toolEscalation(name: string): ToolEscalation {
  return escalationByTool.get(name) ?? EMPTY
}

/** 测试专用：直接注入缓存 */
export function __setEscalationForTest(entries: Record<string, ToolEscalation>): void {
  escalationByTool = new Map(Object.entries(entries))
}

/**
 * 记录一条安全策略命中日志（category='security'）。
 * 按**该策略自身的动作**归因，不受同工具其它策略影响（避免串档）。
 * 语义为"门禁判定时该策略施加了何种要求"，而非最终执行结果——故 confirm/approve 记为
 * pending_approval（等待用户/审批），deny 记为 failed（阻止执行）。
 * @param policyId 命中的策略 id
 * @param toolName 工具名
 * @param action 该策略自身的收紧动作（deny/approve/confirm）
 */
export async function recordPolicyHit(
  policyId: string,
  toolName: string,
  action: EscalationAction
): Promise<void> {
  const policy = await getSecurityPolicyRule(policyId).catch(() => undefined)
  // deny=拦截（failed）；approve/confirm=施加了审批/确认要求，结果待定（pending_approval）
  const status = action === 'deny' ? 'failed' : 'pending_approval'
  record({
    category: 'security',
    module: '安全策略',
    summary: `策略「${policy?.name ?? policyId}」命中工具「${toolName}」：${actionLabel(action)}`,
    status,
    toolId: toolName,
    metadata: { policyId, toolName, action }
  })
}

/** 收紧动作中文 */
function actionLabel(action: EscalationAction): string {
  if (action === 'deny') return '阻止执行'
  if (action === 'approve') return '需审批'
  return '需二次确认'
}
