/**
 * 工具运行时埋点
 *
 * 真实工具调用（聊天 agent-loop / 任务编排 executor）经此写入 toolRunLogs，
 * 使「工具权限」页的运行日志与今日调用统计反映真实使用（而非仅手动测试）。
 * best-effort：写入失败静默，绝不影响工具执行主流程。
 */
import type { ToolRunLog, ToolResult } from '../types'
import { putToolRunLog } from '../store/db'
import { maskSecrets } from '../skills/skillService'
import { catalogRiskOf } from './toolCatalog'
import { gateRuntime } from './toolGate'
import { newId } from '../util/id'

/** 记录一次真实工具调用的入参 */
export interface RecordToolRunInput {
  /** 工具名（= toolId，与 catalog/ag_tools 关联） */
  toolId: string
  /** 调用来源（如 聊天 / 任务编排） */
  source: string
  /** 触发智能体 */
  agent: string
  /** 输入摘要（脱敏前，可为对象序列化文本） */
  input?: string
  /** 结果摘要（脱敏前） */
  result: string
  /** 是否错误结果 */
  isError: boolean
  /** 耗时（毫秒） */
  durationMs: number
}

/**
 * 写入一条真实工具运行日志（脱敏 + best-effort）
 *
 * MCP 工具（mcp__ 前缀）不在工具页 catalog 内，跳过以免污染工具页统计。
 * @param input 运行信息
 */
export function recordToolRun(input: RecordToolRunInput): void {
  if (input.toolId.startsWith('mcp__')) return
  const log: ToolRunLog = {
    id: newId(),
    toolId: input.toolId,
    ranAt: Date.now(),
    agent: input.agent,
    source: input.source,
    inputSummary: maskSecrets(input.input ?? '').slice(0, 200) || '（无输入）',
    result: maskSecrets(input.result).slice(0, 300),
    status: input.isError ? 'failed' : 'success',
    riskLevel: catalogRiskOf(input.toolId),
    durationMs: input.durationMs
  }
  void putToolRunLog(log).catch(() => undefined)
}

/**
 * 按工具的运行护栏（超时/重试）执行一次工具调用
 *
 * - 超时：>0 时用链接的 AbortController，到时中断底层执行并返回错误结果；父信号中断优先透传、不重试。
 * - 重试：仅对「返回错误结果或抛异常」重试至多 retryCount 次；父信号已中断则不再重试。
 * 未配置护栏时行为等价于直接执行一次。
 *
 * @param toolName 工具名（读取 gateRuntime 配置）
 * @param run 实际执行器，接收生效的中断信号
 * @param parentSignal 上游中断信号
 */
export async function executeWithGuards(
  toolName: string,
  run: (signal: AbortSignal) => Promise<ToolResult>,
  parentSignal?: AbortSignal
): Promise<ToolResult> {
  const { timeout, retryCount } = gateRuntime(toolName)
  const maxRetry = Math.max(0, retryCount ?? 0)
  // 配置以「秒」为单位（与 ToolRuntimeConfig/UI 一致），转毫秒
  const timeoutMs = timeout && timeout > 0 ? timeout * 1000 : 0

  let last: ToolResult = { content: '工具未执行', isError: true }
  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    if (parentSignal?.aborted) return { content: '已中断', isError: true }

    const ac = new AbortController()
    const onParentAbort = (): void => ac.abort()
    parentSignal?.addEventListener('abort', onParentAbort, { once: true })

    // 用 Promise.race 真正限制墙钟时间：超时即中断信号（对遵守 signal 的工具生效）并返回超时结果。
    // 注意：浏览器动作工具（click/navigate 等）底层无法真正取消，超时后其副作用可能仍在后台发生，
    // 因此超时一律不重试，避免重复触发不可逆动作（重复点击/提交）。
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutMarker = Symbol('timeout')
    try {
      const raced = timeoutMs
        ? await Promise.race([
            run(ac.signal),
            new Promise<typeof timeoutMarker>((resolve) => {
              timer = setTimeout(() => {
                ac.abort()
                resolve(timeoutMarker)
              }, timeoutMs)
            })
          ])
        : await run(ac.signal)

      if (raced === timeoutMarker) {
        // 超时：直接返回，不重试
        return { content: `工具「${toolName}」执行超时（${timeoutMs / 1000}s）`, isError: true }
      }
      last = raced as ToolResult
    } catch (e) {
      last = { content: `工具执行异常：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    } finally {
      if (timer) clearTimeout(timer)
      parentSignal?.removeEventListener('abort', onParentAbort)
    }

    // 父信号中断：透传、不重试
    if (parentSignal?.aborted) return last
    // 成功即返回；失败且还有重试次数则继续（仅正常返回的错误可安全重试，超时已在上面拦截）
    if (!last.isError) return last
  }
  return last
}
