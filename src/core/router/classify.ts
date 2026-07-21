/**
 * 意图分类器
 *
 * 用一次非流式模型调用，把用户输入判定到 chat/knowledge/web/agent 四车道之一。
 * 严格要求 JSON 输出，解析失败或低置信一律降级到 chat，绝不阻塞主流程。
 */
import type { Message, ModelConfig } from '../types'
import { chat } from '../llm'
import { newId } from '../util/id'
import { startTimer } from '../log/runLogger'
import { CONFIDENCE_THRESHOLD, type Route, type RouteDecision } from './types'

/** 合法车道集合（校验模型输出用） */
const VALID_ROUTES: readonly Route[] = ['chat', 'knowledge', 'web', 'agent']

/** 分类器上下文（提供给模型判定的辅助信息） */
export interface ClassifyContext {
  /** 最近 1-2 轮对话摘要，供指代消解（可空） */
  recentContext?: string
  /** 当前是否有 MCP 知识库在线（无则不应产出 knowledge 车道） */
  mcpKnowledgeOnline: boolean
}

/** 构造分类系统提示 */
function buildPrompt(ctx: ClassifyContext): string {
  const kbLine = ctx.mcpKnowledgeOnline
    ? '- knowledge：涉及项目/业务内部规范、私有知识，需查知识库作答'
    : '- knowledge：（当前无在线知识库，不要选此项）'
  return `你是一个意图路由分类器。判定用户输入应走哪条车道，只输出 JSON，不要任何多余文字。

四条车道：
- chat：闲聊、常识问答、基于已有上下文即可回答；以及对本助手自身的配置操作——新增/修改/切换/删除大模型、管理模型设置（这些由内置工具在对话内完成，不是网页操作）
${kbLine}
- web：需要实时/外部信息（最新动态、时效数据、站外资料）
- agent：明确的多步浏览器操作指令（如在某网站下单、填表、连续点击网页元素）

输出格式（严格 JSON，route 必须是 chat/knowledge/web/agent 之一）：
{"route":"chat","confidence":0.0,"reason":"简短理由"}

判定原则：
- 拿不准、意图模糊时选 chat。
- 只有出现明确的"帮我在…（某网站/页面）操作/执行"类多步指令才选 agent。
- "配置/设置/切换/删除模型"是对本助手的设置，一律走 chat，不要因为当前开着某模型厂商的网站就误判为 agent。
- 单纯问"最新/现在/今天"的外部事实才选 web。`
}

/** 从模型输出中截取首个 JSON 对象并解析（导出供单测） */
export function parseDecision(text: string): { route: Route; confidence: number; reason: string } | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
    const route = obj.route
    if (typeof route !== 'string' || !VALID_ROUTES.includes(route as Route)) return null
    const rawConf = typeof obj.confidence === 'number' ? obj.confidence : 0
    const confidence = Math.max(0, Math.min(1, rawConf))
    const reason = typeof obj.reason === 'string' ? obj.reason : ''
    return { route: route as Route, confidence, reason }
  } catch {
    return null
  }
}

/** 兜底决策：统一降级到 chat */
function fallback(reason: string): RouteDecision {
  return { route: 'chat', confidence: 1, reason, source: 'fallback' }
}

/**
 * 对用户输入分类，返回路由决策
 *
 * 任何异常（超时/中断/解析失败/低置信）都降级到 chat，不抛出。
 * @param model 分类所用模型（复用当前激活模型）
 * @param input 用户输入原文
 * @param ctx 分类上下文
 * @param signal 中断信号
 */
export async function classifyIntent(
  model: ModelConfig,
  input: string,
  ctx: ClassifyContext,
  signal?: AbortSignal
): Promise<RouteDecision> {
  const done = startTimer({
    category: 'model',
    module: '意图分类',
    modelId: model.id,
    summary: `意图分类：${input.slice(0, 40)}`,
    metadata: { provider: model.provider }
  })

  const now = Date.now()
  const userContent = ctx.recentContext
    ? `最近对话摘要：\n${ctx.recentContext}\n\n本轮输入：${input}`
    : input
  const messages: Message[] = [
    { id: newId(), role: 'system', content: buildPrompt(ctx), createdAt: now },
    { id: newId(), role: 'user', content: userContent, createdAt: now }
  ]

  try {
    let text = ''
    for await (const delta of chat(model, messages, { signal })) {
      if (delta.content) text += delta.content
    }
    const parsed = parseDecision(text)
    if (!parsed) {
      done({ status: 'success', outputSummary: '解析失败，降级 chat' })
      return fallback('分类结果无法解析，按对话处理')
    }
    // 无在线知识库时纠正误判
    if (parsed.route === 'knowledge' && !ctx.mcpKnowledgeOnline) {
      done({ status: 'success', outputSummary: '无知识库，降级 chat' })
      return fallback('当前无在线知识库，按对话处理')
    }
    // 低置信降级
    if (parsed.confidence < CONFIDENCE_THRESHOLD) {
      done({ status: 'success', outputSummary: `低置信(${parsed.confidence})，降级 chat` })
      return fallback('意图不明确，按对话处理')
    }
    done({ status: 'success', outputSummary: `${parsed.route}(${parsed.confidence})` })
    return { ...parsed, source: 'classifier' }
  } catch (e) {
    const aborted = signal?.aborted || (e as Error)?.name === 'AbortError'
    done(aborted ? { status: 'cancelled' } : { status: 'failed', errorMessage: (e as Error)?.message })
    return fallback('分类调用失败，按对话处理')
  }
}
