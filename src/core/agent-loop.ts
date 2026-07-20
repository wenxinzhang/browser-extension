/**
 * Agent Loop —— 智能体主循环
 *
 * 调模型 → 解析 tool_calls → 执行工具 → 结果回灌 → 循环，直到模型给出最终答复
 * 或达到最大步数。以事件流形式产出，供 UI 增量展示（文本增量/工具开始/工具结果/完成）。
 * 通过 AbortController 中断；工具执行异常回灌为错误结果让模型自愈。
 */
import type { Message, ModelConfig, ToolCall, ToolResult, ToolRiskLevel } from './types'
import { chat, type ToolDef } from './llm'
import { getTool } from './tools/registry'
import { newId } from './util/id'
import { startTimer } from './log/runLogger'
import { recordToolRun, executeWithGuards } from './tools/toolRuntime'
import { gateDecision } from './tools/toolGate'

/** 循环最大步数（一步 = 一次模型调用 + 其工具执行），防失控 */
const MAX_STEPS = 8

/** Agent Loop 产出的事件 */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool-start'; call: ToolCall }
  | { type: 'tool-result'; callId: string; toolName: string; result: ToolResult }
  | { type: 'assistant-message'; message: Message }
  | { type: 'done' }

/** 工具执行前的确认征询信息 */
export interface ToolConfirmInfo {
  name: string
  riskLevel: ToolRiskLevel
  /** 是否为需审批级别（比普通二次确认更高） */
  needsApproval: boolean
}

/** Agent Loop 选项 */
export interface AgentLoopOptions {
  /** 中断信号 */
  signal?: AbortSignal
  /** 供模型调用的工具定义（为空则纯聊天，不进入工具循环） */
  tools?: ToolDef[]
  /** 会话 ID（用于运行日志串联；不影响循环逻辑） */
  sessionId?: string
  /**
   * 高风险工具执行前的确认回调：返回 true 放行、false 取消。
   * 达到确认门槛的工具会先征询它；未提供且工具需审批时，安全起见拦截。
   */
  confirmTool?: (info: ToolConfirmInfo) => Promise<boolean>
}

/**
 * 消费一次模型流式响应，产出文本增量并聚合结果（文本 + 工具调用）
 * @param config 模型配置
 * @param messages 请求消息
 * @param options 选项
 */
async function* runOnce(
  config: ModelConfig,
  messages: Message[],
  options: AgentLoopOptions
): AsyncGenerator<AgentEvent, { content: string; toolCalls: ToolCall[] }, unknown> {
  let content = ''
  let toolCalls: ToolCall[] = []
  // 模型调用埋点（fire-and-forget）。token 用量/首 token 时间当前 ChatDelta 未返回，暂缺（见开发计划决策③）
  const done = startTimer({
    category: 'model',
    module: '模型调用',
    modelId: config.id,
    sessionId: options.sessionId,
    summary: `模型调用 ${config.name ?? config.modelId ?? config.id}`,
    metadata: { provider: config.provider, source: config.source, streaming: true }
  })
  try {
    for await (const delta of chat(config, messages, { signal: options.signal, tools: options.tools })) {
      if (delta.content) {
        content += delta.content
        yield { type: 'text', delta: delta.content }
      }
      if (delta.toolCalls) toolCalls = delta.toolCalls
    }
    done({
      status: options.signal?.aborted ? 'cancelled' : 'success',
      outputSummary: content,
      metadata: { provider: config.provider, source: config.source, streaming: true, toolCallCount: toolCalls.length }
    })
  } catch (e) {
    // 用户主动中断（AbortError）记为已取消，避免污染错误率统计；其余记失败。异常照常向上抛，不改变控制流。
    const aborted = options.signal?.aborted || (e as Error)?.name === 'AbortError'
    done(
      aborted
        ? { status: 'cancelled' }
        : { status: 'failed', errorMessage: (e as Error)?.message ?? '模型调用失败' }
    )
    throw e
  }
  return { content, toolCalls }
}

/**
 * 执行一个工具调用，返回结果（未知工具/异常都转为错误结果，不抛出）
 * @param call 工具调用
 * @param signal 中断信号
 */
async function execTool(
  call: ToolCall,
  signal?: AbortSignal,
  sessionId?: string,
  confirmTool?: (info: ToolConfirmInfo) => Promise<boolean>
): Promise<ToolResult> {
  // 运行日志埋点（fire-and-forget，不影响返回值/控制流）。
  // MCP 工具（mcp__ 前缀）在 adapter 层已按 category='mcp' 单独埋点，此处跳过避免重复记录。
  const isMcp = call.name.startsWith('mcp__')
  const done = isMcp
    ? () => ''
    : startTimer({
        category: 'tool',
        module: '工具执行',
        toolId: call.name,
        sessionId,
        summary: `工具 ${call.name}`,
        inputSummary: call.arguments
      })

  const tool = getTool(call.name)
  if (!tool) {
    done({ status: 'failed', errorMessage: `未知工具：${call.name}`, summary: `工具 ${call.name}（未知）` })
    return { content: `未知工具：${call.name}`, isError: true }
  }
  // 门禁：达到确认门槛的工具执行前征询用户；需审批却无确认入口时拦截（不静默放行）。
  // MCP 工具不在 catalog 内、按默认低风险处理，通常不触发。
  const gate = gateDecision(call.name)
  if (gate.needsConfirmation) {
    if (confirmTool) {
      const ok = await confirmTool({ name: call.name, riskLevel: gate.riskLevel, needsApproval: gate.needsApproval })
      if (!ok) {
        done({ status: 'cancelled', errorMessage: '用户取消' })
        return { content: `已取消执行工具「${call.name}」（用户未确认）。`, isError: true }
      }
    } else if (gate.needsApproval) {
      done({ status: 'failed', errorMessage: '需审批但无确认入口' })
      return { content: `工具「${call.name}」需人工审批，当前无审批入口，已拦截。`, isError: true }
    }
  }
  let args: Record<string, unknown> = {}
  try {
    args = call.arguments ? (JSON.parse(call.arguments) as Record<string, unknown>) : {}
  } catch {
    done({ status: 'failed', errorMessage: '工具参数解析失败' })
    return { content: `工具参数解析失败：${call.arguments}`, isError: true }
  }
  const startedAt = Date.now()
  // 经运行护栏（超时/重试）执行；内部已捕获异常并转错误结果
  const result = await executeWithGuards(call.name, (s) => tool.execute(args, s), signal)
  done({
    status: result.isError ? 'failed' : 'success',
    outputSummary: result.content,
    errorMessage: result.isError ? result.content : undefined
  })
  // 工具页运行日志埋点（真实调用；MCP 工具在内部跳过）
  recordToolRun({
    toolId: call.name,
    source: '聊天',
    agent: 'chat',
    input: call.arguments,
    result: result.content,
    isError: Boolean(result.isError),
    durationMs: Date.now() - startedAt
  })
  return result
}

/**
 * 构造一条工具结果消息（回灌模型 + 供 UI 渲染）
 * @param call 对应的工具调用
 * @param result 执行结果
 */
function toolMessage(call: ToolCall, result: ToolResult): Message {
  return {
    id: newId(),
    role: 'tool',
    content: result.content,
    toolCallId: call.id,
    toolName: call.name,
    card: result.card,
    isError: result.isError,
    createdAt: Date.now()
  }
}

/**
 * 运行 Agent Loop
 *
 * @param config 模型配置
 * @param baseMessages 起始消息（含 system/历史/本轮 user）
 * @param options 选项（中断信号、工具定义）
 * @yields AgentEvent 事件流；结束以 done 收尾
 */
export async function* runAgentLoop(
  config: ModelConfig,
  baseMessages: Message[],
  options: AgentLoopOptions = {}
): AsyncGenerator<AgentEvent, void, unknown> {
  const messages = [...baseMessages]

  for (let step = 0; step < MAX_STEPS; step++) {
    if (options.signal?.aborted) break

    const { content, toolCalls } = yield* runOnce(config, messages, options)

    // 记录本步 assistant 消息（可能含工具调用）
    const assistantMsg: Message = {
      id: newId(),
      role: 'assistant',
      content,
      toolCalls: toolCalls.length ? toolCalls : undefined,
      createdAt: Date.now()
    }
    messages.push(assistantMsg)
    yield { type: 'assistant-message', message: assistantMsg }

    // 无工具调用 → 已是最终答复，结束
    if (toolCalls.length === 0) break

    // 逐个执行工具并回灌结果
    for (const call of toolCalls) {
      if (options.signal?.aborted) break
      yield { type: 'tool-start', call }
      const result = await execTool(call, options.signal, options.sessionId, options.confirmTool)
      const tMsg = toolMessage(call, result)
      messages.push(tMsg)
      yield { type: 'tool-result', callId: call.id, toolName: call.name, result }
    }
  }

  yield { type: 'done' }
}
