/**
 * 运行日志服务层
 *
 * 统一运行日志的唯一数据入口。数据由两部分合并：
 * 1) 埋点写入的 runLogs（source='logged'，见 runLogger）；
 * 2) 既有 store 的「只读聚合映射」（source='aggregated'）：messages(对话) / skillLogs(Skill) /
 *    toolRunLogs(工具) / memoryHitLogs(记忆) / taskSteps(系统执行)。
 * 合并后统一过滤/排序/分页/统计。组件只通过本服务访问日志，绝不直接读 store。
 *
 * 说明：聚合为运行时构造，不落库；埋点为增量真实记录。历史（埋点前）数据靠聚合补足，
 * 因此模型/工具/MCP 类的「历史」记录会较少（无埋点前无从追溯），属预期。
 */
import type {
  RunLog,
  RunLogQuery,
  RunLogPageResult,
  RunLogStats,
  RunLogCategoryCounts,
  LogStatus,
  Message,
  SkillRunLog,
  ToolRunLog,
  MemoryHitLog,
  AgentStep
} from '../types'
import {
  listAllRunLogs,
  listAllMessages,
  listAllSkillLogs,
  listAllToolRunLogs,
  listAllMemoryHitLogs,
  listAllTaskSteps,
  getRunLog,
  listRunLogsBySession,
  pruneRunLogsBefore
} from '../store/db'
import { maskSecrets, redactDeep } from '../util/redact'
import { filterLogs, sortLogs, paginate, computeTotalPages, clampPage, computeStats, computeCategoryCounts } from '../../options/settings/logs/logFilter'

/** 默认日志保留天数（安全策略模块落地前的占位来源） */
const DEFAULT_RETENTION_DAYS = 30

/** 智能体角色 → 展示名 */
const AGENT_NAME: Record<string, string> = {
  planner: '规划智能体',
  navigator: '执行智能体',
  validator: '校验智能体'
}
function agentName(id?: string): string | undefined {
  if (!id) return undefined
  return AGENT_NAME[id] ?? id
}

/** SkillRunLog / ToolRunLog 的状态 → 统一 LogStatus */
function mapRunStatus(s: SkillRunLog['status'] | ToolRunLog['status']): LogStatus {
  switch (s) {
    case 'success':
      return 'success'
    case 'failed':
      return 'failed'
    case 'rejected':
      return 'rejected'
    case 'awaiting':
      return 'pending_approval'
    case 'canceled':
      return 'cancelled'
    case 'timeout':
      return 'timeout'
    default:
      return 'success'
  }
}

/** 截断为摘要 */
function summarize(text: string, max = 120): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

// ============ 聚合适配器（既有 store → RunLog，只读，不落库） ============

/** 对话消息 → 运行日志（user/assistant 轮次；tool 消息并入工具类） */
function fromMessages(msgs: (Message & { threadId: string })[]): RunLog[] {
  const out: RunLog[] = []
  for (const m of msgs) {
    // 仅把 user/assistant 作为对话日志；tool 消息映射为工具执行（聚合）
    if (m.role === 'user' || m.role === 'assistant') {
      out.push({
        id: `agg-msg-${m.id}`,
        sessionId: m.threadId,
        requestId: m.threadId,
        traceId: m.threadId,
        category: 'conversation',
        level: 'info',
        status: 'success',
        module: '智能体对话',
        agentId: m.role === 'assistant' ? 'navigator' : undefined,
        agentName: m.role === 'assistant' ? '智能体' : '用户',
        summary: `${m.role === 'user' ? '用户' : '智能体'}：${summarize(maskSecrets(m.content))}`,
        inputSummary: m.role === 'user' ? summarize(maskSecrets(m.content)) : undefined,
        outputSummary: m.role === 'assistant' ? summarize(maskSecrets(m.content)) : undefined,
        startedAt: m.createdAt,
        source: 'aggregated',
        createdAt: m.createdAt
      })
    } else if (m.role === 'tool') {
      out.push({
        id: `agg-msg-${m.id}`,
        sessionId: m.threadId,
        requestId: m.threadId,
        category: 'tool',
        level: m.isError ? 'error' : 'info',
        status: m.isError ? 'failed' : 'success',
        module: '工具执行',
        toolId: m.toolName,
        summary: `工具 ${m.toolName ?? '?'}：${summarize(maskSecrets(m.content))}`,
        outputSummary: summarize(maskSecrets(m.content)),
        startedAt: m.createdAt,
        source: 'aggregated',
        createdAt: m.createdAt
      })
    }
  }
  return out
}

/** Skill 运行日志 → 运行日志 */
function fromSkillLogs(logs: SkillRunLog[]): RunLog[] {
  return logs.map((l) => ({
    id: `agg-skill-${l.id}`,
    category: 'skill' as const,
    level: l.status === 'failed' ? ('error' as const) : ('info' as const),
    status: mapRunStatus(l.status),
    module: 'Skill 调用',
    agentId: l.agent,
    agentName: agentName(l.agent),
    skillId: l.skillId,
    summary: `Skill ${l.skillId}：${summarize(l.result)}`,
    inputSummary: summarize(l.inputSummary),
    outputSummary: summarize(l.result),
    duration: l.durationMs,
    startedAt: l.ranAt,
    endedAt: l.ranAt + (l.durationMs ?? 0),
    metadata: { trigger: l.trigger },
    source: 'aggregated' as const,
    createdAt: l.ranAt
  }))
}

/** 工具运行日志 → 运行日志 */
function fromToolLogs(logs: ToolRunLog[]): RunLog[] {
  return logs.map((l) => ({
    id: `agg-tool-${l.id}`,
    category: 'tool' as const,
    level: l.status === 'failed' ? ('error' as const) : ('info' as const),
    status: mapRunStatus(l.status),
    module: '工具执行',
    agentId: l.agent,
    agentName: agentName(l.agent),
    toolId: l.toolId,
    skillId: l.skill,
    summary: `工具 ${l.toolId}：${summarize(l.result)}`,
    inputSummary: summarize(l.inputSummary),
    outputSummary: summarize(l.result),
    duration: l.durationMs,
    startedAt: l.ranAt,
    endedAt: l.ranAt + (l.durationMs ?? 0),
    metadata: { source: l.source, riskLevel: l.riskLevel },
    source: 'aggregated' as const,
    createdAt: l.ranAt
  }))
}

/** 记忆命中日志 → 运行日志 */
function fromMemoryHits(logs: MemoryHitLog[]): RunLog[] {
  return logs.map((l) => ({
    id: `agg-mem-${l.id}`,
    category: 'memory' as const,
    level: 'info' as const,
    status: 'success' as const,
    module: '记忆检索',
    agentId: l.agent,
    agentName: agentName(l.agent),
    memoryFileIds: [l.fileId],
    summary: `记忆检索：${summarize(l.querySummary)}（${l.adopted ? '已采用' : '未采用'}，相似度 ${(l.similarity * 100).toFixed(0)}%）`,
    inputSummary: summarize(l.querySummary),
    duration: l.durationMs,
    startedAt: l.createdAt,
    endedAt: l.createdAt + (l.durationMs ?? 0),
    metadata: { similarity: l.similarity, adopted: l.adopted },
    source: 'aggregated' as const,
    createdAt: l.createdAt
  }))
}

/** 任务步骤 → 运行日志（系统执行事件） */
function fromTaskSteps(steps: (AgentStep & { taskId: string })[]): RunLog[] {
  return steps.map((s) => ({
    id: `agg-step-${s.id}`,
    category: 'system' as const,
    level: s.status === 'error' ? ('error' as const) : ('info' as const),
    status: s.status === 'error' ? ('failed' as const) : s.status === 'running' ? ('running' as const) : ('success' as const),
    module: '系统事件',
    agentId: s.agent,
    agentName: agentName(s.agent),
    requestId: s.taskId,
    sessionId: s.taskId,
    summary: `${agentName(s.agent)}：${summarize(maskSecrets(s.thinking || s.result || s.action?.name || '执行步骤'))}`,
    inputSummary: s.action
      ? summarize(maskSecrets(`${s.action.name} ${JSON.stringify(redactDeep(s.action.params ?? {}))}`))
      : undefined,
    outputSummary: s.result ? summarize(maskSecrets(s.result)) : undefined,
    startedAt: s.createdAt,
    source: 'aggregated' as const,
    createdAt: s.createdAt
  }))
}

// ============ 合并与查询 ============

/**
 * 载入并合并全部日志（埋点 + 聚合）。
 * 去重策略：埋点(logged)优先；聚合(aggregated)的 id 带来源前缀不会与埋点冲突。
 */
async function loadAll(): Promise<RunLog[]> {
  const [logged, msgs, skillLogs, toolLogs, memHits, steps] = await Promise.all([
    listAllRunLogs().catch(() => [] as RunLog[]),
    listAllMessages().catch(() => []),
    listAllSkillLogs().catch(() => []),
    listAllToolRunLogs().catch(() => []),
    listAllMemoryHitLogs().catch(() => []),
    listAllTaskSteps().catch(() => [])
  ])
  const aggregated = [
    ...fromMessages(msgs),
    ...fromSkillLogs(skillLogs),
    ...fromToolLogs(toolLogs),
    ...fromMemoryHits(memHits),
    ...fromTaskSteps(steps)
  ]
  return [...logged, ...aggregated]
}

/**
 * 载入并合并全部日志（公开）。供 composable 一次性取全量后在客户端过滤/分页/统计，
 * 避免 list/getStats/getCategories 各自重复 loadAll。返回按开始时间倒序。
 */
export async function loadAllLogs(): Promise<RunLog[]> {
  return sortLogs(await loadAll(), 'desc')
}

/** 分页查询运行日志（合并 + 过滤 + 排序 + 分页） */
export async function list(query: RunLogQuery): Promise<RunLogPageResult> {
  const all = await loadAll()
  const matched = filterLogs(all, query)
  const sorted = sortLogs(matched, query.sortDir ?? 'desc')
  const totalPages = computeTotalPages(sorted.length, query.pageSize)
  const page = clampPage(query.page, totalPages)
  return { list: paginate(sorted, page, query.pageSize), total: sorted.length, page, pageSize: query.pageSize }
}

/** 顶部统计（今日维度 + 保留天数） */
export async function getStats(): Promise<RunLogStats> {
  const all = await loadAll()
  const retentionDays = await getRetentionPolicy()
  return computeStats(all, retentionDays)
}

/**
 * 各分类数量（作用于「除分类外」的当前筛选结果，使分类计数随其它筛选联动）。
 * @param query 当前筛选（category 字段忽略）
 */
export async function getCategories(query: Partial<RunLogQuery> = {}): Promise<RunLogCategoryCounts> {
  const all = await loadAll()
  const withoutCategory = { ...query, category: undefined }
  return computeCategoryCounts(filterLogs(all, withoutCategory))
}

/** 按 id 获取单条（先查埋点库，再回退聚合集合） */
export async function getById(id: string): Promise<RunLog | undefined> {
  if (!id.startsWith('agg-')) {
    const logged = await getRunLog(id).catch(() => undefined)
    if (logged) return logged
  }
  const all = await loadAll()
  return all.find((l) => l.id === id)
}

/**
 * 获取一条日志的执行链路：同会话/同请求的日志按时间排序。
 * 无分布式 trace 基础设施，用 sessionId/requestId 关联（诚实近似）。
 */
export async function getTrace(logId: string): Promise<RunLog[]> {
  const log = await getById(logId)
  if (!log) return []
  const key = log.sessionId ?? log.requestId
  if (!key) return [log]
  // 埋点库按会话直接取，聚合部分从全量过滤，合并按时间排序
  const [loggedBySession, all] = await Promise.all([
    listRunLogsBySession(key).catch(() => [] as RunLog[]),
    loadAll()
  ])
  const aggBySession = all.filter(
    (l) => l.source === 'aggregated' && (l.sessionId === key || l.requestId === key)
  )
  const merged = [...loggedBySession, ...aggBySession]
  return sortLogs(merged, 'asc')
}

/** 读取日志保留天数（安全策略模块落地前返回默认值） */
export async function getRetentionPolicy(): Promise<number> {
  // TODO(安全策略): 模块落地后从其配置读取 retentionDays
  return DEFAULT_RETENTION_DAYS
}

/** 按保留期清理埋点日志（聚合数据随源 store 生命周期，不在此清理），返回删除条数 */
export async function pruneByRetention(now: number = Date.now()): Promise<number> {
  const days = await getRetentionPolicy()
  const cutoff = now - days * 24 * 60 * 60 * 1000
  return pruneRunLogsBefore(cutoff).catch(() => 0)
}

// ============ 导出 ============

/** 导出格式 */
export type ExportFormat = 'csv' | 'json' | 'jsonl'

/** 导出范围 */
export type ExportScope = 'filtered' | 'page' | 'all'

/** 可导出字段（与列对应） */
export const EXPORT_FIELDS = [
  'startedAt',
  'requestId',
  'agentName',
  'category',
  'module',
  'summary',
  'status',
  'duration',
  'errorMessage'
] as const
export type ExportField = (typeof EXPORT_FIELDS)[number]

/** 字段中文表头 */
const FIELD_HEADER: Record<ExportField, string> = {
  startedAt: '时间',
  requestId: '请求ID',
  agentName: '智能体',
  category: '类型',
  module: '模块',
  summary: '内容摘要',
  status: '状态',
  duration: '耗时(ms)',
  errorMessage: '错误摘要'
}

/** 导出选项 */
export interface ExportOptions {
  format: ExportFormat
  scope: ExportScope
  fields: ExportField[]
  /** page 范围时的当前页与页大小 */
  page?: number
  pageSize?: number
}

/** 导出结果（供前端触发下载） */
export interface ExportResult {
  content: string
  mimeType: string
  filename: string
}

/** CSV 单元格转义（含公式注入防护） */
function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v)
  // 防 CSV 注入：以 = + - @ 开头的值在 Excel/WPS 会被当公式执行，前置单引号使其变为文本
  if (/^[=+\-@]/.test(s)) s = `'${s}`
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 取字段展示值（时间格式化、脱敏） */
function fieldValue(log: RunLog, f: ExportField): string {
  if (f === 'startedAt') return new Date(log.startedAt).toISOString()
  if (f === 'duration') return log.duration != null ? String(log.duration) : ''
  const v = log[f]
  return v == null ? '' : maskSecrets(String(v))
}

/**
 * 导出日志（应用筛选 + 脱敏 + 字段选择）。前端流式生成，不导出未脱敏原始数据。
 * @param query 当前筛选条件
 * @param options 导出选项
 */
export async function exportLogs(query: Partial<RunLogQuery>, options: ExportOptions): Promise<ExportResult> {
  const all = await loadAll()
  const matched = sortLogs(filterLogs(all, query), query.sortDir ?? 'desc')

  // 范围裁剪
  let rows = matched
  if (options.scope === 'page' && options.page && options.pageSize) {
    rows = paginate(matched, options.page, options.pageSize)
  }
  // 'filtered' 与 'all' 都导出全部命中（'all' 语义为忽略分页，等同 filtered 全量）

  const fields = options.fields.length ? options.fields : [...EXPORT_FIELDS]
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const baseName = `run-logs-${ts}`

  if (options.format === 'json') {
    // 结构化导出：整对象深度脱敏
    const data = rows.map((r) => redactDeep(pickFields(r, fields)))
    return { content: JSON.stringify(data, null, 2), mimeType: 'application/json', filename: `${baseName}.json` }
  }
  if (options.format === 'jsonl') {
    const lines = rows.map((r) => JSON.stringify(redactDeep(pickFields(r, fields))))
    return { content: lines.join('\n'), mimeType: 'application/x-ndjson', filename: `${baseName}.jsonl` }
  }
  // CSV
  const header = fields.map((f) => FIELD_HEADER[f]).join(',')
  const body = rows.map((r) => fields.map((f) => csvCell(fieldValue(r, f))).join(',')).join('\n')
  // 前置 BOM 便于 Excel 正确识别 UTF-8
  return { content: `﻿${header}\n${body}`, mimeType: 'text/csv;charset=utf-8', filename: `${baseName}.csv` }
}

/** 取对象子字段 */
function pickFields(log: RunLog, fields: ExportField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) out[f] = log[f]
  return out
}



