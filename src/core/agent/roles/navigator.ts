/**
 * 执行智能体（Navigator）
 *
 * 接收任务上下文与当前页面状态，决定下一步浏览器动作。通过 function calling
 * 让模型在浏览器动作工具中择一调用；模型的文本视为本步思考。返回思考与动作。
 */
import type { AgentAction, Message, ModelConfig } from '../../types'
import { chat, type ToolDef } from '../../llm'
import { parseFinal } from '../../llm/suggest'

/** Navigator 系统提示 */
export const NAVIGATOR_PROMPT = `你是浏览器自动化的执行智能体。你会看到任务目标、当前页面信息和可交互元素表。
你的职责：每一步只做一件事——从提供的浏览器动作工具中选择一个来推进任务。

规则：
- 每一步必须调用一个工具，不要只输出文字。
- 点击或输入时，index 必须来自当前"可交互元素"表中的编号。
- 需要信息时用 extract_content；页面没加载好用 wait；找不到目标可 scroll 或 navigate。
- 当任务目标已经达成时，调用 done 工具给出最终结果，这是结束任务的唯一方式。
- 简要说明你这一步的意图（一句话），再调用工具。`

/** Navigator 决策结果 */
export interface NavigatorDecision {
  /** 本步思考（模型文本） */
  thinking: string
  /** 决定执行的动作；模型未调用工具时为 null */
  action: AgentAction | null
}

/**
 * 让 Navigator 基于当前上下文决定下一步动作
 * @param model 模型配置
 * @param messages 任务上下文消息
 * @param tools 可用的浏览器动作工具定义
 * @param signal 中断信号
 */
export async function decideNavigatorAction(
  model: ModelConfig,
  messages: Message[],
  tools: ToolDef[],
  signal: AbortSignal
): Promise<NavigatorDecision> {
  let text = ''
  let action: AgentAction | null = null

  for await (const delta of chat(model, messages, { signal, tools })) {
    if (delta.content) text += delta.content
    if (delta.toolCalls?.length) {
      const call = delta.toolCalls[0]
      let params: Record<string, unknown> = {}
      try {
        params = call.arguments ? (JSON.parse(call.arguments) as Record<string, unknown>) : {}
      } catch {
        params = {}
      }
      action = { name: call.name, params }
    }
  }

  return { thinking: parseFinal(text).content.trim(), action }
}
