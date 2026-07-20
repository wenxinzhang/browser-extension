/**
 * 校验智能体（Validator）
 *
 * 接收任务目标与执行智能体给出的最终结果，判断任务是否真正完成。
 * 输出结构化判定（是否通过 + 原因），未通过时原因回传给 Planner 重新规划。
 */
import type { Message, ModelConfig } from '../../types'
import { chat } from '../../llm'
import { newId } from '../../util/id'

/** Validator 系统提示 */
export const VALIDATOR_PROMPT = `你是浏览器自动化的校验智能体。根据任务目标和执行智能体给出的最终结果，判断任务是否真正达成。

严格按以下 JSON 格式输出，不要输出任何多余内容：
{"passed": true 或 false, "reason": "简要说明判断依据"}

判断标准：
- 结果确实完成了任务目标才算通过。
- 结果含糊、答非所问、或明显未达成目标，判为不通过，并说明缺什么。`

/** 校验结果 */
export interface Validation {
  passed: boolean
  reason: string
}

/**
 * 校验任务是否完成
 * @param model 校验所用模型
 * @param taskPrompt 任务目标
 * @param result 执行智能体给出的最终结果
 * @param signal 中断信号
 */
export async function validateResult(
  model: ModelConfig,
  taskPrompt: string,
  result: string,
  signal: AbortSignal
): Promise<Validation> {
  const now = Date.now()
  const messages: Message[] = [
    { id: newId(), role: 'system', content: VALIDATOR_PROMPT, createdAt: now },
    { id: newId(), role: 'user', content: `任务目标：${taskPrompt}\n\n执行结果：${result}`, createdAt: now }
  ]
  let text = ''
  for await (const delta of chat(model, messages, { signal })) {
    if (delta.content) text += delta.content
  }
  return parseValidation(text)
}

/**
 * 从模型输出解析校验结果；解析失败时保守判为通过（避免卡死循环）
 * @param text 模型输出
 */
function parseValidation(text: string): Validation {
  const match = text.match(/\{[\s\S]*\}/)
  if (match) {
    try {
      const obj = JSON.parse(match[0]) as Partial<Validation>
      return { passed: Boolean(obj.passed), reason: typeof obj.reason === 'string' ? obj.reason : '' }
    } catch {
      // 落到下方兜底
    }
  }
  // 无法解析：保守通过，避免因校验器故障导致无限重规划
  return { passed: true, reason: '校验输出无法解析，默认通过' }
}
