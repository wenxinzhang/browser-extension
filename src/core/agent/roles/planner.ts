/**
 * 规划智能体（Planner）
 *
 * 接收任务目标、当前页面状态与已发生的执行摘要，产出下一阶段的高层计划；
 * 遇阻（校验未通过）时基于原因重新规划。仅输出文字计划，不调用工具。
 */
import type { Message, ModelConfig } from '../../types'
import { chat } from '../../llm'
import { newId } from '../../util/id'

/** Planner 系统提示 */
export const PLANNER_PROMPT = `你是浏览器自动化的规划智能体。根据任务目标和当前页面状态，给出清晰、简洁的下一阶段行动计划，指导执行智能体操作浏览器。

规则：
- 输出 2-5 条编号步骤的高层计划，聚焦"接下来该做什么"，不要写具体元素编号。
- 若上下文提供了"已验证的成功经验"，优先据此规划，可直接沿用其思路以少走弯路。
- 如果收到"上一轮未完成的原因"，请针对性调整计划，换一种思路，不要重复失败的做法。
- 只输出计划本身，不要额外寒暄。`

/**
 * 生成/更新行动计划
 * @param model 规划所用模型
 * @param taskPrompt 任务目标
 * @param context 当前页面状态文本 + 可选的失败原因
 * @param signal 中断信号
 */
export async function makePlan(
  model: ModelConfig,
  taskPrompt: string,
  context: string,
  signal: AbortSignal
): Promise<string> {
  const now = Date.now()
  const messages: Message[] = [
    { id: newId(), role: 'system', content: PLANNER_PROMPT, createdAt: now },
    { id: newId(), role: 'user', content: `任务目标：${taskPrompt}\n\n${context}`, createdAt: now }
  ]
  let text = ''
  for await (const delta of chat(model, messages, { signal })) {
    if (delta.content) text += delta.content
  }
  return text.trim()
}
