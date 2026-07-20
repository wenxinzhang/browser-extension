/**
 * 运行日志埋点器（fire-and-forget）
 *
 * 供执行热路径（llm.chat / execTool / mcp.callTool / executor / 错误 catch）调用，
 * 追加一条 RunLog 到 IndexedDB。**核心约束**：
 * - 绝不抛错：任何内部失败都吞掉（try/catch + .catch），不影响调用方主流程。
 * - 绝不阻塞：record() 同步返回，写库异步进行，不 await。
 * - 绝不改变调用方的返回值/控制流：调用点只加「一行」记录，不参与业务判断。
 *
 * 另提供轻量内存事件总线：同上下文（如 options 页自身）可即时收到新日志用于实时更新。
 */
import type { RunLog, LogCategory, LogLevel, LogStatus } from '../types'
import { putRunLog } from '../store/db'
import { maskSecrets } from '../util/redact'
import { newId } from '../util/id'

/** 新日志事件监听器 */
type RunLogListener = (log: RunLog) => void
const listeners = new Set<RunLogListener>()

/** 订阅新日志（返回取消订阅函数） */
export function onRunLog(listener: RunLogListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** record 入参（除自动补齐字段外的可选项） */
export interface RecordInput {
  category: LogCategory
  module: string
  summary: string
  status?: LogStatus
  level?: LogLevel
  agentId?: string
  agentName?: string
  sessionId?: string
  requestId?: string
  traceId?: string
  parentLogId?: string
  projectId?: string
  inputSummary?: string
  outputSummary?: string
  errorCode?: string
  errorMessage?: string
  duration?: number
  startedAt?: number
  endedAt?: number
  modelId?: string
  skillId?: string
  toolId?: string
  mcpServerId?: string
  memoryFileIds?: string[]
  approvalId?: string
  metadata?: Record<string, unknown>
}

/** 摘要类字段写库长度上限（防止大参数/大输出整段落库，影响存储与展示层性能） */
const MAX_SUMMARY = 500

/** 脱敏 + 截断（用于写库前的摘要类字段） */
function clip(text: string | undefined, max = MAX_SUMMARY): string | undefined {
  if (!text) return undefined
  const masked = maskSecrets(text)
  return masked.length > max ? `${masked.slice(0, max)}…` : masked
}

/** 依状态推断默认级别 */
function defaultLevel(status: LogStatus): LogLevel {
  if (status === 'failed' || status === 'timeout') return 'error'
  if (status === 'rejected' || status === 'pending_approval') return 'warn'
  return 'info'
}

/**
 * 记录一条运行日志（fire-and-forget，摘要类字段自动脱敏）。
 * @returns 生成的日志 id（便于调用点串联子日志的 parentLogId）；内部失败也返回 id，不抛错。
 */
export function record(input: RecordInput): string {
  const id = newId()
  try {
    const now = Date.now()
    const status = input.status ?? 'success'
    const log: RunLog = {
      id,
      category: input.category,
      module: input.module,
      summary: clip(input.summary ?? '') ?? '',
      status,
      level: input.level ?? defaultLevel(status),
      agentId: input.agentId,
      agentName: input.agentName,
      sessionId: input.sessionId,
      requestId: input.requestId,
      traceId: input.traceId ?? input.requestId,
      parentLogId: input.parentLogId,
      projectId: input.projectId,
      inputSummary: clip(input.inputSummary),
      outputSummary: clip(input.outputSummary),
      errorCode: input.errorCode,
      errorMessage: clip(input.errorMessage),
      duration: input.duration,
      startedAt: input.startedAt ?? now,
      endedAt: input.endedAt,
      modelId: input.modelId,
      skillId: input.skillId,
      toolId: input.toolId,
      mcpServerId: input.mcpServerId,
      memoryFileIds: input.memoryFileIds,
      approvalId: input.approvalId,
      metadata: input.metadata,
      source: 'logged',
      createdAt: now
    }
    // 异步落库，失败静默（不阻塞、不抛错）
    void putRunLog(log).catch(() => {})
    // 同步通知同上下文订阅者（实时更新）
    for (const l of listeners) {
      try {
        l(log)
      } catch {
        // 单个监听器异常不影响其它
      }
    }
  } catch {
    // 埋点自身任何异常都不得影响调用方
  }
  return id
}

/**
 * 计时辅助：开始一段操作，返回一个在结束时记录日志的函数。
 * 用法：const done = startTimer({...}); ...; done({status:'success', outputSummary})
 */
export function startTimer(base: Omit<RecordInput, 'startedAt' | 'duration' | 'endedAt'>): (
  finish?: Partial<RecordInput>
) => string {
  const startedAt = Date.now()
  return (finish: Partial<RecordInput> = {}) => {
    const endedAt = Date.now()
    return record({
      ...base,
      ...finish,
      startedAt,
      endedAt,
      duration: endedAt - startedAt
    })
  }
}
