/**
 * 记忆中心服务 —— 模型建议（懒加载，默认不落库，须确认）
 *
 * 调当前模型为一个记忆文件生成改写建议；接受建议时经 memoryCore 写入新版本。
 * 对外经 memoryService.ts 再导出。
 */
import type { MemoryFile, MemorySuggestion } from '../types'
import { newId } from '../util/id'
import { MemoryValidationError, getFile, assertContentSafe, writeNewVersion } from './memoryCore'

/** 建议生成的系统指令：要求输出结构化 JSON 数组 */
const SUGGEST_PROMPT = `你是记忆维护助手。给定一个"记忆文件"的当前内容，请提出 0~4 条改进建议：
可以是补充遗漏、更新过时、删除冗余、修正冲突。

输出要求：严格输出 JSON 数组，每个元素形如
{"type":"add|update|remove|resolve-conflict","summary":"一句话说明","originalSnippet":"相关原文(可空)","suggestedContent":"建议写入或替换的内容","riskLevel":"L0|L1|L2"}
不要输出 JSON 以外的任何文字。若无建议，输出 []。`

/** 合法的建议类型 / 风险枚举（解析校验用） */
const VALID_TYPES = ['add', 'update', 'remove', 'resolve-conflict']
const VALID_RISKS = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

/**
 * 解析模型返回的建议 JSON（容错：剥离代码围栏，失败返回空）
 * @param raw 模型完整输出
 * @param fileId 目标文件 ID
 */
function parseSuggestions(raw: string, fileId: string): MemorySuggestion[] {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()
  let arr: unknown
  try {
    arr = JSON.parse(cleaned)
  } catch {
    return []
  }
  if (!Array.isArray(arr)) return []
  const now = Date.now()
  return arr.slice(0, 4).map((entry): MemorySuggestion => {
    const o = (entry ?? {}) as Record<string, unknown>
    const type = VALID_TYPES.includes(o.type as string)
      ? (o.type as MemorySuggestion['type'])
      : 'add'
    const riskLevel = VALID_RISKS.includes(o.riskLevel as string)
      ? (o.riskLevel as MemorySuggestion['riskLevel'])
      : 'L1'
    return {
      id: newId(),
      fileId,
      type,
      summary: String(o.summary ?? '（无摘要）'),
      originalSnippet: o.originalSnippet ? String(o.originalSnippet) : undefined,
      suggestedContent: String(o.suggestedContent ?? ''),
      riskLevel,
      createdAt: now
    }
  })
}

/**
 * 调用当前模型，为某文件生成改写建议（懒加载；无模型时抛错）
 * @param fileId 文件 ID
 * @param signal 中断信号
 */
export async function getModelSuggestions(
  fileId: string,
  signal?: AbortSignal
): Promise<MemorySuggestion[]> {
  const file = await getFile(fileId)
  if (!file) throw new MemoryValidationError('记忆文件不存在')

  // 从存储解析当前模型（服务层不依赖 Vue 组件态）；兜底链与聊天/任务/划词一致，见 resolveActiveModel
  const { getModels, getPreferences, resolveActiveModel } = await import('../store/settings')
  const [models, prefs] = await Promise.all([getModels(), getPreferences()])
  const model = resolveActiveModel(models, prefs.activeModelId)
  if (!model) {
    throw new MemoryValidationError('尚未配置模型，无法生成建议。请先到「模型设置」添加并选择模型。')
  }

  const { chat } = await import('../llm')
  const now = Date.now()
  const reqMessages = [
    { id: 'sys', role: 'system' as const, content: SUGGEST_PROMPT, createdAt: now },
    {
      id: 'usr',
      role: 'user' as const,
      content: `记忆文件《${file.name}》当前内容：\n"""\n${file.content}\n"""`,
      createdAt: now
    }
  ]
  let text = ''
  for await (const delta of chat(model, reqMessages, { signal })) text += delta.content
  return parseSuggestions(text, fileId)
}

/**
 * 计算接受建议后的目标内容（按建议类型：删除/替换/追加）
 * @param content 当前内容
 * @param suggestion 建议
 */
function applySuggestion(content: string, suggestion: MemorySuggestion): string {
  if (suggestion.type === 'remove' && suggestion.originalSnippet) {
    return content.replace(suggestion.originalSnippet, '').replace(/\n{3,}/g, '\n\n')
  }
  if (suggestion.type === 'update' && suggestion.originalSnippet) {
    return content.replace(suggestion.originalSnippet, suggestion.suggestedContent)
  }
  // add / resolve-conflict：追加到文末
  return `${content}\n\n${suggestion.suggestedContent}`
}

/**
 * 接受一条模型建议：把建议内容写入文件（新版本，来源标记 suggestion）
 * @param fileId 文件 ID
 * @param suggestion 建议对象（可能经用户编辑）
 */
export async function acceptSuggestion(
  fileId: string,
  suggestion: MemorySuggestion
): Promise<MemoryFile> {
  const file = await getFile(fileId)
  if (!file) throw new MemoryValidationError('记忆文件不存在')
  const nextContent = applySuggestion(file.content, suggestion)
  assertContentSafe(nextContent)
  return writeNewVersion(fileId, nextContent, 'suggestion', `接受模型建议：${suggestion.summary}`, '模型建议')
}
