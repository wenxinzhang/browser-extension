/**
 * 长期记忆 —— 自动抽取
 *
 * 会话达到轮次阈值时，调模型从近期对话中抽取"值得长期记住"的用户偏好/稳定事实，
 * 去重后落库。抽取失败一律吞掉，绝不影响主对话流程（best-effort）。
 */
import type { Message, ModelConfig, MemoryItem } from '../types'
import { chat } from '../llm'
import { addMemory } from './longterm'

/** 触发自动抽取的最小用户消息轮次（达到即尝试抽取一次） */
export const EXTRACT_TURN_THRESHOLD = 4

/** 参与抽取的最近消息条数上限（控制 token 成本） */
const MAX_SOURCE_MESSAGES = 20

/** 单次抽取新增记忆条数上限（防噪声） */
const MAX_NEW_ITEMS = 5

/** 抽取用的系统指令：要求逐行输出稳定偏好/事实，无则输出"无" */
const EXTRACT_PROMPT = `你是对话记忆抽取器。请从下面的对话中，抽取值得跨会话长期记住的"用户稳定偏好或事实"。

只抽取：用户明确表达的长期偏好（如"回答用中文、要简洁"）、关于用户的稳定事实（如职业、常用技术栈、固定习惯）。
不要抽取：一次性的临时请求、上下文相关的话题、模型自己说的话、不确定的猜测。

输出要求：
- 每条一行，以"- "开头，一句话，陈述句，中文。
- 最多 5 条，只保留最有价值的。
- 若没有任何值得长期记住的内容，只输出一个字：无`

/**
 * 把消息列表压成供抽取的纯文本对话记录（只取 user/assistant，截取最近若干条）
 * @param messages 会话消息
 */
function buildTranscript(messages: Message[]): string {
  const dialog = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-MAX_SOURCE_MESSAGES)
  return dialog
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content}`)
    .join('\n')
}

/**
 * 消费完整流式输出，拼成完整文本（抽取无需逐块展示）
 * @param config 模型配置
 * @param messages 请求消息
 * @param signal 中断信号
 */
async function collectFull(
  config: ModelConfig,
  messages: Message[],
  signal?: AbortSignal
): Promise<string> {
  let text = ''
  for await (const delta of chat(config, messages, { signal })) text += delta.content
  return text
}

/**
 * 解析模型抽取输出为记忆内容数组
 * @param raw 模型完整输出
 */
function parseExtracted(raw: string): string[] {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '无') return []
  return trimmed
    .split('\n')
    .map((line) => line.replace(/^[-*•\s]+/, '').trim())
    .filter((line) => line && line !== '无')
    .slice(0, MAX_NEW_ITEMS)
}

/**
 * 判断一条待写入记忆是否与已有记忆重复（归一化后完全相同即视为重复）
 * @param content 待写入内容
 * @param existing 已有记忆
 */
function isDuplicate(content: string, existing: MemoryItem[]): boolean {
  const norm = (s: string): string => s.replace(/[\s，。、；;,.]/g, '').toLowerCase()
  const key = norm(content)
  return existing.some((m) => norm(m.content) === key)
}

/**
 * 从会话抽取长期记忆并落库（best-effort，失败静默）
 *
 * @param config 模型配置
 * @param messages 当前会话消息
 * @param threadId 来源会话 ID
 * @param existing 已有记忆（用于去重）
 * @param signal 中断信号
 * @returns 实际新增的记忆内容数组（可能为空）
 */
export async function extractMemories(
  config: ModelConfig,
  messages: Message[],
  threadId: string,
  existing: MemoryItem[],
  signal?: AbortSignal
): Promise<string[]> {
  const transcript = buildTranscript(messages)
  if (!transcript) return []

  const reqMessages: Message[] = [
    { id: 'sys', role: 'system', content: EXTRACT_PROMPT, createdAt: Date.now() },
    { id: 'usr', role: 'user', content: `对话记录：\n"""\n${transcript}\n"""`, createdAt: Date.now() }
  ]

  const raw = await collectFull(config, reqMessages, signal)
  const candidates = parseExtracted(raw)

  // 逐条去重后写入（增量写，dedupe 依据实时更新的已知集合）
  const added: string[] = []
  const known = [...existing]
  for (const content of candidates) {
    if (isDuplicate(content, known)) continue
    const next = await addMemory(content, [], threadId)
    known.length = 0
    known.push(...next)
    added.push(content)
  }
  return added
}
