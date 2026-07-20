/**
 * 长期记忆 —— 存储、检索与注入
 *
 * 跨会话记住用户偏好/事实（如"回答用中文、简洁"）。数据存 chrome.storage.local
 * （见 store/settings.ts）。检索采用"最近 + 关键词命中"的轻量策略，不用 embedding；
 * 注入时受总量预算约束，超出按相关度/时间裁剪。
 */
import type { MemoryItem } from '../types'
import { getMemory, saveMemory } from '../store/settings'
import { newId } from '../util/id'

/** 注入 system prompt 的记忆总字数预算（超出则裁剪） */
const INJECT_CHAR_BUDGET = 800

/** 单次注入的最大条数（预算之外再加条数上限，避免碎片过多） */
const MAX_INJECT_ITEMS = 12

/** 获取全部记忆条目 */
export function listMemory(): Promise<MemoryItem[]> {
  return getMemory()
}

/**
 * 新增一条记忆
 * @param content 记忆内容
 * @param tags 标签（便于检索）
 * @param sourceThreadId 来源会话 ID（自动抽取时带上）
 * @returns 新增后的完整列表
 */
export async function addMemory(
  content: string,
  tags: string[] = [],
  sourceThreadId?: string
): Promise<MemoryItem[]> {
  const item: MemoryItem = {
    id: newId(),
    content: content.trim(),
    tags,
    sourceThreadId,
    createdAt: Date.now()
  }
  const list = await getMemory()
  const next = [item, ...list]
  await saveMemory(next)
  return next
}

/**
 * 更新一条记忆
 * @param id 记忆 ID
 * @param patch 局部字段
 * @returns 更新后的完整列表
 */
export async function updateMemory(
  id: string,
  patch: Partial<Pick<MemoryItem, 'content' | 'tags'>>
): Promise<MemoryItem[]> {
  const list = await getMemory()
  const next = list.map((m) => (m.id === id ? { ...m, ...patch } : m))
  await saveMemory(next)
  return next
}

/**
 * 删除一条记忆
 * @param id 记忆 ID
 * @returns 删除后的完整列表
 */
export async function removeMemory(id: string): Promise<MemoryItem[]> {
  const list = await getMemory()
  const next = list.filter((m) => m.id !== id)
  await saveMemory(next)
  return next
}

/** 清空全部记忆 */
export async function clearMemory(): Promise<void> {
  await saveMemory([])
}

/**
 * 提取查询文本中的中文二元组 + 英文词，作为关键词匹配单元
 *
 * 中文无空格分词，用相邻二字（bigram）近似；英文按非字母数字切词。
 * @param text 原始文本
 */
function tokenize(text: string): string[] {
  const lower = text.toLowerCase()
  const tokens: string[] = []
  // 英文/数字词
  const words = lower.match(/[a-z0-9]+/g)
  if (words) tokens.push(...words)
  // 中文二元组
  const han = lower.match(/[一-龥]+/g)
  if (han) {
    for (const seg of han) {
      if (seg.length === 1) {
        tokens.push(seg)
      } else {
        for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2))
      }
    }
  }
  return tokens
}

/**
 * 计算一条记忆与查询的相关度分数（关键词命中数，命中标签额外加权）
 * @param item 记忆条目
 * @param queryTokens 查询分词
 */
function scoreItem(item: MemoryItem, queryTokens: Set<string>): number {
  if (queryTokens.size === 0) return 0
  const contentTokens = tokenize(item.content)
  let score = 0
  for (const t of contentTokens) if (queryTokens.has(t)) score += 1
  // 标签命中权重更高（标签是人工/模型标注的关键信号）
  for (const tag of item.tags) {
    for (const t of tokenize(tag)) if (queryTokens.has(t)) score += 2
  }
  return score
}

/**
 * 按"关键词命中优先，其次最近"挑选相关记忆
 *
 * 先取与 query 有命中的条目（按分数降序、同分按时间倒序）；不足时用最近条目补足，
 * 保证即使无命中也能带上最新偏好。
 * @param query 当前用户输入（关键词来源）
 * @param items 全部记忆
 * @param limit 最大条数
 */
export function selectRelevant(query: string, items: MemoryItem[], limit = MAX_INJECT_ITEMS): MemoryItem[] {
  if (items.length === 0) return []
  const queryTokens = new Set(tokenize(query))

  const scored = items
    .map((item) => ({ item, score: scoreItem(item, queryTokens) }))
    .sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt)

  const hit = scored.filter((s) => s.score > 0).map((s) => s.item)
  if (hit.length >= limit) return hit.slice(0, limit)

  // 命中不足：用最近条目补足（去重）
  const chosen = new Set(hit.map((m) => m.id))
  const byRecent = [...items].sort((a, b) => b.createdAt - a.createdAt)
  const result = [...hit]
  for (const m of byRecent) {
    if (result.length >= limit) break
    if (!chosen.has(m.id)) {
      result.push(m)
      chosen.add(m.id)
    }
  }
  return result
}

/**
 * 组装注入 system prompt 的记忆文本；受字数预算约束，超出即停止追加
 *
 * @param query 当前用户输入，用于相关性检索
 * @param items 全部记忆（由调用方传入，避免重复读存储）
 * @returns 注入文本；无可注入内容时返回 null
 */
export function buildMemoryContext(query: string, items: MemoryItem[]): string | null {
  const relevant = selectRelevant(query, items)
  if (relevant.length === 0) return null

  const lines: string[] = []
  let used = 0
  for (const m of relevant) {
    const line = `- ${m.content}`
    if (used + line.length > INJECT_CHAR_BUDGET && lines.length > 0) break
    lines.push(line)
    used += line.length
  }
  if (lines.length === 0) return null

  return ['以下是关于该用户的已知长期记忆（偏好/事实），回答时应参考并保持一致：', ...lines].join('\n')
}
