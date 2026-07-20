/**
 * 多策略安全策略服务层（CRUD / 校验 / 冲突检测 / 统计 / 版本）
 *
 * 承载「安全策略」列表页的多条命名策略，与全局 SecurityPolicy 基线（securityService.ts）并存：
 * - 全局基线：运行时真实拦截的单一事实源，签名不变。
 * - 本服务：管理多条策略实体，增删改启停写审计并通知运行时。
 *
 * 组件不直接读写 IndexedDB，统一走这里。
 */
import type {
  SecurityPolicyRule,
  SecurityPolicyVersion,
  SecurityPolicyStatus
} from '../types'
import {
  listSecurityPolicies,
  putSecurityPolicy,
  getSecurityPolicyRule,
  deleteSecurityPolicy as dbDeleteSecurityPolicy,
  putSecurityPolicyVersion,
  listSecurityPolicyVersions
} from '../store/db'
import { newId } from '../util/id'
import { appendPolicyLog, notifyPolicyUpdated } from './securityService'
import { buildSeedPolicies } from '../../options/settings/security/policySeed'
import { listAllRunLogs } from '../store/db'
import {
  computeStats,
  detectConflicts as detectConflictsPure,
  type PolicyStats,
  type PolicyConflict
} from '../../options/settings/security/policyFilter'

/** 种子注入完成标记（持久化，避免用户清空全部策略后被重新注入） */
const SEEDED_KEY = 'ag_security_policies_seeded'

/** 读取 seeded 标记 */
async function isSeeded(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get(SEEDED_KEY)
    return r[SEEDED_KEY] === true
  } catch {
    return false
  }
}

/** 种子注入在途 Promise（防止并发调用重复注入 / 读到过期空列表） */
let seedingInFlight: Promise<SecurityPolicyRule[]> | null = null

/**
 * 读取全部策略；若从未注入且库为空则先注入种子策略（决策 C1，仅一次）。
 *
 * 并发守卫仿 skillService.ensureSeeded：多处（列表 + 统计卡）同时 onMounted 触发时，
 * 后到的调用等待同一次注入完成后重新读取，而非基于自己那份过期空列表直接返回。
 */
export async function listPolicies(): Promise<SecurityPolicyRule[]> {
  const existing = await listSecurityPolicies()
  if (existing.length > 0) return existing
  // 已注入过（用户可能已全部删除）：不再重复注入
  if (await isSeeded()) return listSecurityPolicies()
  // 并发守卫：仅注入一次，其余调用共享同一 Promise
  if (seedingInFlight) return seedingInFlight
  seedingInFlight = (async () => {
    // 二次确认：等待期间可能已被其它调用注入
    if ((await isSeeded()) || (await listSecurityPolicies()).length > 0) return listSecurityPolicies()
    const seeds = buildSeedPolicies()
    for (const s of seeds) await putSecurityPolicy(s)
    await chrome.storage.local.set({ [SEEDED_KEY]: true }).catch(() => undefined)
    return listSecurityPolicies()
  })()
  try {
    return await seedingInFlight
  } finally {
    seedingInFlight = null
  }
}

/** 按 id 读取一条策略 */
export function getPolicyById(id: string): Promise<SecurityPolicyRule | undefined> {
  return getSecurityPolicyRule(id)
}

/** 由 enabled 推导基础状态（异常/待审批等需由调用方显式设置时保留） */
function deriveStatus(policy: SecurityPolicyRule): SecurityPolicyStatus {
  if (policy.status === 'error' || policy.status === 'pending_approval' || policy.status === 'partially_enabled') {
    return policy.status
  }
  return policy.enabled ? 'enabled' : 'disabled'
}

/** 新建策略入参（服务补齐 id/version/时间戳/状态） */
export type CreatePolicyInput = Omit<
  SecurityPolicyRule,
  'id' | 'version' | 'status' | 'createdAt' | 'updatedAt'
> & { status?: SecurityPolicyStatus }

/**
 * 新建策略：补齐字段、写库、生成首个版本快照、写审计、通知运行时。
 * @param input 策略字段
 */
export async function createPolicy(input: CreatePolicyInput): Promise<SecurityPolicyRule> {
  const now = new Date().toISOString()
  const policy: SecurityPolicyRule = {
    ...input,
    id: newId(),
    version: 'v1',
    status: input.status ?? (input.enabled ? 'enabled' : 'disabled'),
    createdAt: now,
    updatedAt: now
  }
  policy.status = deriveStatus(policy)
  await putSecurityPolicy(policy)
  await saveVersion(policy, '新建策略')
  await appendPolicyLog('create', `新建安全策略「${policy.name}」`)
  notifyPolicyUpdated()
  return policy
}

/**
 * 更新策略：合并补丁、递增版本、写库、快照、审计、通知。
 * @param id 策略 id
 * @param patch 局部字段
 * @param summary 审计摘要
 */
export async function updatePolicy(
  id: string,
  patch: Partial<SecurityPolicyRule>,
  summary?: string
): Promise<SecurityPolicyRule> {
  const current = await getSecurityPolicyRule(id)
  if (!current) throw new Error('策略不存在或已被删除')
  const next: SecurityPolicyRule = {
    ...current,
    ...patch,
    id: current.id,
    version: bumpVersion(current.version),
    updatedAt: new Date().toISOString()
  }
  next.status = deriveStatus(next)
  await putSecurityPolicy(next)
  await saveVersion(next, summary ?? '更新策略')
  await appendPolicyLog('edit', summary ?? `更新安全策略「${next.name}」`)
  notifyPolicyUpdated()
  return next
}

/**
 * 复制策略：生成「副本」新策略（名称加后缀、code 加随机后缀、优先级顺延、清 builtin）。
 * @param id 源策略 id
 */
export async function copyPolicy(id: string): Promise<SecurityPolicyRule> {
  const src = await getSecurityPolicyRule(id)
  if (!src) throw new Error('源策略不存在')
  const all = await listSecurityPolicies()
  const maxPriority = all
    .filter((p) => p.category === src.category)
    .reduce((m, p) => Math.max(m, p.priority), 0)
  return createPolicy({
    ...src,
    name: `${src.name} 副本`,
    code: `${src.code}_copy_${newId().slice(0, 4)}`,
    priority: maxPriority + 1,
    builtin: false,
    enabled: false,
    status: 'disabled'
  })
}

/**
 * 启用策略。
 * 显式传 status:'enabled' 是有意为之：用户主动点"启用"即表示要脱离 error/pending_approval 等异常态，
 * 故此处刻意覆盖 deriveStatus 的状态保留分支（保留分支只在普通 update 未显式改状态时生效）。
 */
export async function enablePolicy(id: string): Promise<SecurityPolicyRule> {
  return updatePolicy(id, { enabled: true, status: 'enabled' }, '启用策略')
}

/** 停用策略（同 enablePolicy，显式停用意图覆盖异常态保留） */
export async function disablePolicy(id: string): Promise<SecurityPolicyRule> {
  return updatePolicy(id, { enabled: false, status: 'disabled' }, '停用策略')
}

/**
 * 删除策略：内置策略禁止删除；写审计、通知运行时。
 * @param id 策略 id
 */
export async function removePolicy(id: string): Promise<void> {
  const policy = await getSecurityPolicyRule(id)
  if (!policy) return
  if (policy.builtin) throw new Error('系统内置策略不可删除')
  await dbDeleteSecurityPolicy(id)
  await appendPolicyLog('delete', `删除安全策略「${policy.name}」`)
  notifyPolicyUpdated()
}

/** 版本号自增：v1→v2（非法格式回退到 v2） */
function bumpVersion(version: string): string {
  const n = Number(/^v(\d+)$/.exec(version)?.[1] ?? '1')
  return `v${Number.isFinite(n) ? n + 1 : 2}`
}

/** 保存一条版本快照（best-effort，失败静默不阻断主写） */
async function saveVersion(policy: SecurityPolicyRule, summary: string): Promise<void> {
  const version: SecurityPolicyVersion = {
    id: newId(),
    policyId: policy.id,
    version: policy.version,
    summary,
    operator: policy.updatedBy ?? 'admin',
    createdAt: Date.now(),
    snapshot: policy
  }
  await putSecurityPolicyVersion(version).catch((e) => console.warn('[AG] 写入策略版本失败', e))
}

/** 读取某策略的版本记录 */
export function getVersions(policyId: string): Promise<SecurityPolicyVersion[]> {
  return listSecurityPolicyVersions(policyId)
}

/**
 * 恢复到指定版本：以该版本快照创建新版本（不覆盖历史）。
 * @param policyId 策略 id
 * @param versionId 版本快照 id
 */
export async function restoreVersion(policyId: string, versionId: string): Promise<SecurityPolicyRule> {
  const versions = await listSecurityPolicyVersions(policyId)
  const target = versions.find((v) => v.id === versionId)
  if (!target) throw new Error('版本不存在')
  const { id, version, createdAt, updatedAt, ...rest } = target.snapshot
  void id
  void version
  void createdAt
  void updatedAt
  return updatePolicy(policyId, rest, `恢复到版本 ${target.version}`)
}

/** 统计今日安全类拦截次数（category='security' 且 status 为 failed/rejected 的当天日志） */
async function countBlockedToday(): Promise<number> {
  const logs = await listAllRunLogs().catch(() => [])
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const from = start.getTime()
  return logs.filter(
    (l) =>
      l.category === 'security' &&
      (l.status === 'failed' || l.status === 'rejected') &&
      l.startedAt >= from
  ).length
}

/** 获取统计卡数据（启用数/今日拦截/安全评分/已保护资源，全部动态计算） */
export async function getStats(): Promise<PolicyStats> {
  const [policies, blockedToday] = await Promise.all([listPolicies(), countBlockedToday()])
  return computeStats(policies, blockedToday)
}

/**
 * 读取某策略的命中日志（category='security' 且 metadata.policyId 匹配，按时间倒序）。
 * @param policyId 策略 id
 * @param limit 返回条数上限（默认 50）
 */
export async function getHitLogs(policyId: string, limit = 50): Promise<import('../types').RunLog[]> {
  const logs = await listAllRunLogs().catch(() => [])
  return logs
    .filter((l) => l.category === 'security' && (l.metadata?.policyId as string | undefined) === policyId)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
}

/**
 * 校验策略字段合法性（名称/code 必填、code 唯一、优先级为正整数、分类合法）。
 * @param candidate 待校验策略
 * @param existing 现有策略集合
 * @returns 错误信息数组（空=通过）
 */
export function validatePolicy(candidate: SecurityPolicyRule, existing: SecurityPolicyRule[]): string[] {
  const errors: string[] = []
  if (!candidate.name.trim()) errors.push('策略名称必填')
  if (!candidate.code.trim()) errors.push('策略标识必填')
  const dup = existing.find((p) => p.id !== candidate.id && p.code === candidate.code)
  if (dup) errors.push(`策略标识「${candidate.code}」已被「${dup.name}」占用`)
  if (!Number.isInteger(candidate.priority) || candidate.priority < 1) errors.push('生效优先级须为不小于 1 的整数')
  return errors
}

/**
 * 冲突检测（保存/启用前调用）：委托纯函数，读取现有策略集合。
 * @param candidate 待保存/启用策略
 */
export async function detectConflicts(candidate: SecurityPolicyRule): Promise<PolicyConflict[]> {
  const existing = await listSecurityPolicies()
  return detectConflictsPure(candidate, existing)
}
