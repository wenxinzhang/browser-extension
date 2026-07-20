/**
 * 工具权限管理服务层
 *
 * 收敛工具管理台的所有存储访问。核心是「真实工具 + 存储元数据」叠加模型：
 * - 真实工具（toolCatalog 枚举的内置/浏览器动作工具）：name/description/parameters 只读，
 *   叠加存储在 ag_tools 里的管理元数据（分类/风险/启停/权限/运行限制）。
 * - 用户自建工具（builtin=false）：完整存 ag_tools。
 *
 * 组件不直接读写存储，统一走这里。变更写 IndexedDB 审计 + 通知运行时。
 */
import type { ToolConfig, ToolRunLog, ToolChangeLog, ChangeLogType, ToolCategory } from '../types'
import { getTools, saveTools, migrateTool, emptyToolPermissions, defaultToolRuntime } from '../store/settings'
import {
  putToolRunLog,
  listToolRunLogs,
  deleteToolRunLogs,
  putToolChangeLog,
  listToolChangeLogs,
  aggregateTodayToolStats
} from '../store/db'
import { listCatalog, isSystemRequired, catalogToolNames, type CatalogEntry } from './toolCatalog'
import { maskSecrets, list as listSkills } from '../skills/skillService'
import {
  evaluateTool,
  requiresApproval,
  requiresConfirmation,
  checkCommand,
  riskRank
} from '../security/securityService'
import { getSecurityPolicy } from '../store/settings'
import { newId } from '../util/id'
// 注：getSecurityPolicy 从 store/settings 导入（securityService.getPolicy 是其别名）

/** 校验错误（供上层区分展示） */
export class ToolValidationError extends Error {}

/** 由 catalog 条目构造一个默认 ToolConfig（真实工具的初始元数据） */
function catalogToConfig(entry: CatalogEntry): ToolConfig {
  return migrateTool({
    id: entry.name,
    name: entry.name,
    code: entry.name,
    description: entry.description,
    category: entry.category,
    riskLevel: entry.riskLevel,
    enabled: true,
    status: 'enabled',
    icon: entry.icon,
    builtin: true,
    registered: true,
    protocol: entry.protocol,
    inputSchema: entry.parameters,
    permissions: { ...emptyToolPermissions(), requireConfirmation: riskRank(entry.riskLevel) >= riskRank('L2') },
    runtime: defaultToolRuntime()
  })
}

/**
 * 列出全部工具（真实工具在前，自建工具在后）
 *
 * 真实工具：以 catalog 为准，叠加 ag_tools 中同 name 的管理元数据（启停/风险/权限等）；
 * 关键只读字段（name/description/parameters/builtin/registered）始终以 catalog 为准，防篡改。
 * 自建工具：ag_tools 中不在 catalog 内的条目。
 */
export async function list(): Promise<ToolConfig[]> {
  const stored = await getTools()
  const storedByName = new Map(stored.map((t) => [t.name, t]))
  const catalogNames = catalogToolNames()

  // 真实工具：catalog 定义 + 存储覆盖
  const realTools = listCatalog().map((entry) => {
    const base = catalogToConfig(entry)
    const override = storedByName.get(entry.name)
    if (!override) return base
    // 合并：管理元数据取存储值，只读字段强制回 catalog
    return migrateTool({
      ...base,
      ...override,
      name: entry.name,
      code: entry.name,
      description: entry.description,
      inputSchema: entry.parameters,
      builtin: true,
      registered: true,
      protocol: entry.protocol
    })
  })

  // 自建工具：存储里不属于 catalog 的
  const customTools = stored
    .filter((t) => !catalogNames.has(t.name))
    .map((t) => migrateTool({ ...t, builtin: false }))

  // 今日调用次数 / 最近运行时间：由真实运行日志动态聚合回填（不依赖存储里的陈旧计数），
  // 使统计反映聊天/编排的真实调用。工具以 id 关联日志（真实工具 id=name）。
  const merged = [...realTools, ...customTools]
  try {
    const stats = await aggregateTodayToolStats()
    for (const t of merged) {
      const s = stats.get(t.id)
      if (s) {
        t.invocationCountToday = s.today
        t.lastRunAt = new Date(s.lastRunAt).toISOString()
      } else {
        t.invocationCountToday = 0
      }
    }
  } catch (e) {
    console.warn('[AG] 工具调用统计聚合失败（列表仍可用，计数按 0 显示）', e)
  }
  return merged
}

/** 按 id 获取一个工具 */
export async function getById(id: string): Promise<ToolConfig | undefined> {
  return (await list()).find((t) => t.id === id)
}

/**
 * 把一个工具的管理元数据写回存储（真实工具存覆盖记录，自建工具存完整记录）
 * @param tool 目标工具
 */
async function persist(tool: ToolConfig): Promise<void> {
  const stored = await getTools()
  // 以 id 为存储主键定位（name 仅用于 list() 与 catalog 合并关联，绝不作持久化键，
  // 否则同名工具会互相覆盖导致数据丢失）
  const idx = stored.findIndex((t) => t.id === tool.id)
  const next = stored.slice()
  if (idx === -1) next.push(tool)
  else next[idx] = tool
  await saveTools(next)
}

/**
 * 追加一条工具变更审计（best-effort，失败静默不阻断主写）
 * @param toolId 工具 id
 * @param type 变更类型
 * @param summary 摘要
 */
export async function appendToolChangeLog(
  toolId: string,
  type: ChangeLogType,
  summary: string
): Promise<void> {
  await putToolChangeLog({
    id: newId(),
    toolId,
    type,
    summary,
    source: '人工',
    operator: 'admin',
    createdAt: Date.now()
  }).catch((e) => console.warn('[AG] 写入工具变更审计失败', e))
}

/** 通知运行时工具配置已变化（best-effort，SW 侧预留处理） */
export function notifyToolUpdated(toolId: string, action: ChangeLogType): void {
  try {
    chrome.runtime?.sendMessage?.({ type: 'TOOL_CONFIG_UPDATED', payload: { toolId, action } }).catch(
      () => undefined
    )
  } catch {
    // 无 runtime（测试环境）时静默
  }
}

/**
 * 新建一个自定义工具
 * @param patch 表单字段（至少含 name/code）
 */
export async function create(patch: Partial<ToolConfig>): Promise<ToolConfig> {
  const all = await list()
  const name = (patch.name ?? '').trim()
  const code = (patch.code ?? '').trim()
  if (!name) throw new ToolValidationError('工具名称不能为空')
  if (!code) throw new ToolValidationError('工具标识（code）不能为空')
  if (all.some((t) => t.code === code || t.name === code)) {
    throw new ToolValidationError(`工具标识「${code}」已存在`)
  }
  // name 唯一性：不得与任何既有工具（真实或自建）重名，否则合并/展示会混淆
  if (all.some((t) => t.name === name)) {
    throw new ToolValidationError(`工具名称「${name}」已存在`)
  }
  // 高风险工具默认不自动启用
  const risk = patch.riskLevel ?? 'L0'
  const highRisk = riskRank(risk) >= riskRank('L3')
  const tool = migrateTool({
    ...patch,
    id: newId(),
    name,
    code,
    builtin: false,
    registered: false,
    enabled: highRisk ? false : (patch.enabled ?? true),
    status: highRisk ? 'disabled' : ((patch.enabled ?? true) ? 'enabled' : 'disabled')
  })
  await persist(tool)
  await appendToolChangeLog(tool.id, 'create', `新建工具「${name}」`)
  notifyToolUpdated(tool.id, 'create')
  return tool
}

/**
 * 更新一个工具（真实工具仅可改管理元数据，只读字段被 list 强制回 catalog）
 * @param id 工具 id
 * @param patch 局部字段
 * @param logType 审计类型（默认 edit）
 */
export async function update(
  id: string,
  patch: Partial<ToolConfig>,
  logType: ChangeLogType = 'edit'
): Promise<ToolConfig> {
  const current = await getById(id)
  if (!current) throw new ToolValidationError('工具不存在')
  // code / name 改动需保持唯一（仅自建工具可改；真实工具的这些字段由 list 强制回 catalog）
  const needUniqCheck =
    (patch.code && patch.code !== current.code) || (patch.name && patch.name !== current.name)
  if (needUniqCheck) {
    const all = await list()
    if (patch.code && patch.code !== current.code) {
      const code = patch.code.trim()
      if (all.some((t) => t.id !== id && (t.code === code || t.name === code))) {
        throw new ToolValidationError(`工具标识「${code}」已存在`)
      }
    }
    if (patch.name && patch.name !== current.name) {
      const name = patch.name.trim()
      if (catalogToolNames().has(name) || all.some((t) => t.id !== id && t.name === name)) {
        throw new ToolValidationError(`工具名称「${name}」已存在`)
      }
    }
  }
  const merged = migrateTool({ ...current, ...patch, id, updatedAt: new Date().toISOString() })
  // enabled 与 status 联动（error/pending_approval 由流程决定，不在此覆盖）
  if (merged.status !== 'error' && merged.status !== 'pending_approval') {
    merged.status = merged.enabled ? 'enabled' : 'disabled'
  }
  await persist(merged)
  await appendToolChangeLog(id, logType, `更新工具「${merged.name}」`)
  notifyToolUpdated(id, logType)
  return merged
}

/** 删除一个自定义工具（真实工具不可删；并清理日志/审计） */
export async function remove(id: string): Promise<void> {
  const tool = await getById(id)
  if (!tool) throw new ToolValidationError('工具不存在')
  if (tool.builtin) throw new ToolValidationError('内置工具不可删除')
  const stored = await getTools()
  await saveTools(stored.filter((t) => t.id !== id))
  // 只清理运行日志；变更审计（含本条 delete）永久保留，保证删除动作可追溯、不可篡改
  await deleteToolRunLogs(id).catch(() => undefined)
  await appendToolChangeLog(id, 'delete', `删除工具「${tool.name}」`)
  notifyToolUpdated(id, 'delete')
}

/**
 * 启用/停用一个工具（启用前经全局安全策略校验）
 * @param id 工具 id
 * @param enabled 目标状态
 */
export async function setEnabled(id: string, enabled: boolean): Promise<ToolConfig> {
  const tool = await getById(id)
  if (!tool) throw new ToolValidationError('工具不存在')
  if (!enabled && isSystemRequired(tool.name)) {
    throw new ToolValidationError(`「${tool.name}」是系统必需工具，不可停用`)
  }
  if (enabled) {
    // 启用前策略校验：越界则拒绝
    const { violations } = await evaluateTool({ ...tool, enabled: true })
    if (violations.length) {
      throw new ToolValidationError(`无法启用：违反全局安全策略 —— ${violations.join('；')}`)
    }
  }
  return update(id, { enabled, status: enabled ? 'enabled' : 'disabled' }, 'toggle')
}

/**
 * 更新工具权限（写审计类型 permission）
 * @param id 工具 id
 * @param permissions 权限配置
 */
export async function updatePermissions(
  id: string,
  permissions: ToolConfig['permissions']
): Promise<ToolConfig> {
  return update(id, { permissions }, 'permission')
}

/** 校验工具配置是否合规（返回违规描述；空=合规） */
export async function validateConfig(tool: ToolConfig): Promise<string[]> {
  const { violations } = await evaluateTool(tool)
  const cmd = await checkCommand(tool.command)
  if (cmd.blocked && !violations.some((v) => v.includes('黑名单'))) {
    violations.push(`执行命令命中黑名单「${cmd.pattern}」`)
  }
  return violations
}

/** 能力类型 → 工具分类映射（技能能力与真实工具分类对齐，用于依赖判定） */
const CAP_TYPE_TO_CATEGORY: Record<string, ToolCategory> = {
  cli: 'cli',
  api: 'api',
  database: 'database',
  browser: 'browser',
  file: 'file'
}

/**
 * 工具依赖：引用了该工具的技能（用于停用/删除前提示影响范围）
 *
 * 两种命中方式：
 * 1) 技能显式在 requiredToolIds 里点名该工具（按 id/name/code 匹配）；
 * 2) 技能的能力类型（capabilities[].type）映射到该工具的分类（如 browser 能力 ↔ browser 分类工具），
 *    因为种子技能只声明能力类别、不点名具体工具，仅靠 (1) 对真实工具永远匹配不到。
 */
export async function getDependencies(id: string): Promise<{ skillId: string; skillName: string }[]> {
  const tool = await getById(id)
  if (!tool) return []
  const skills = await listSkills()
  return skills
    .filter((s) => {
      const named = s.permissions?.requiredToolIds?.some((t) => t === id || t === tool.name || t === tool.code)
      const byCapability = s.capabilities?.some((c) => CAP_TYPE_TO_CATEGORY[c.type] === tool.category)
      return Boolean(named || byCapability)
    })
    .map((s) => ({ skillId: s.id, skillName: s.name }))
}

/**
 * 运行测试（受控模拟）：不真实执行系统命令，仅校验参数/权限/策略并记录日志。
 * 真实沙箱执行需 SW/后端能力，超出本次范围。
 * @param id 工具 id
 * @param input 测试输入摘要
 */
export async function runTest(id: string, input: string): Promise<ToolRunLog> {
  const tool = await getById(id)
  if (!tool) throw new ToolValidationError('工具不存在')
  const policy = await getSecurityPolicy()
  const now = Date.now()
  const cmd = await checkCommand(tool.command, policy)
  const needApproval = await requiresApproval(tool, policy)
  const needConfirm = await requiresConfirmation(tool, policy)

  let status: ToolRunLog['status'] = 'success'
  let result = '受控模拟执行：已校验参数与权限，未真实执行命令。'
  if (cmd.blocked) {
    status = 'rejected'
    result = `已拒绝：命令命中全局黑名单「${cmd.pattern}」。`
  } else if (needApproval) {
    status = 'awaiting'
    result = '需人工审批：该工具风险等级达到审批门槛，模拟运行挂起等待审批。'
  }

  const log: ToolRunLog = {
    id: newId(),
    toolId: id,
    ranAt: now,
    agent: 'planner',
    source: '手动测试',
    inputSummary: maskSecrets(input).slice(0, 200) || '（无输入）',
    result: `${result}${needConfirm ? '（需二次确认）' : ''}`,
    status,
    riskLevel: tool.riskLevel,
    durationMs: 120 + Math.floor(Math.random() * 400),
    operator: 'admin'
  }
  await putToolRunLog(log)
  // 不再回填陈旧计数：今日调用/最近运行由 list() 从真实日志动态聚合（含本条测试记录）
  return log
}

/** 读取某工具的运行日志（脱敏） */
export async function getLogs(id: string): Promise<ToolRunLog[]> {
  const logs = await listToolRunLogs(id)
  return logs.map((l) => ({
    ...l,
    inputSummary: maskSecrets(l.inputSummary),
    result: maskSecrets(l.result)
  }))
}

/** 读取某工具的配置变更审计（按时间倒序，最新在前） */
export async function getChangeLogs(id: string): Promise<ToolChangeLog[]> {
  const logs = await listToolChangeLogs(id)
  return logs.sort((a, b) => b.createdAt - a.createdAt)
}
