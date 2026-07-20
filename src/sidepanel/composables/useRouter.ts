/**
 * 意图路由编排 composable
 *
 * 非命令输入的统一入口：判定 MCP 知识库是否在线 → 分类意图 → 按车道分发。
 * chat/knowledge/web 走聊天流式（useChat.send），agent 走任务时间线（useAgent.runTask）。
 * 分类失败/低置信一律降级 chat（由 classifyIntent 保证），不阻塞发送。
 */
import { ref } from 'vue'
import { classifyIntent } from '../../core/router/classify'
import { SEARCH_ORIGIN } from '../../core/tools/webSearch'
import type { Route, RouteDecision } from '../../core/router/types'
import { listTools } from '../../core/tools/registry'
import { requestActivePagePermission } from '../../core/browser/state'
import { useChat } from './useChat'
import { useAgent } from './useAgent'
import { useThreads } from './useThreads'
import { useModels } from './useModels'

/** 分类调用超时（毫秒），防止慢分类拖住整次发送 */
const CLASSIFY_TIMEOUT_MS = 8000

/** 最近一次路由决策（供 UI 展示/调试） */
const lastDecision = ref<RouteDecision | null>(null)

/** 是否有 MCP 知识库工具在线（注册表中存在 mcp__ 前缀工具） */
function mcpKnowledgeOnline(): boolean {
  return listTools().some((t) => t.name.startsWith('mcp__'))
}

/** 取最近两轮对话摘要，供分类器指代消解（best-effort，超长截断） */
function recentContext(): string {
  const { messages } = useThreads()
  const tail = messages.value.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-4)
  if (!tail.length) return ''
  return tail
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content.slice(0, 200)}`)
    .join('\n')
}

/**
 * 在用户手势内预申请搜索引擎域名的 host 权限（web 车道用；被拒不阻断，工具内会提示）
 */
async function requestSearchPermission(): Promise<void> {
  try {
    if (await chrome.permissions.contains({ origins: [SEARCH_ORIGIN] })) return
    await chrome.permissions.request({ origins: [SEARCH_ORIGIN] })
  } catch {
    // 无手势/被拒不阻断主流程
  }
}

/**
 * 分发到智能体任务车道：确保会话存在后运行任务
 * @param text 任务目标
 */
async function dispatchAgent(text: string): Promise<void> {
  const { currentThreadId, createThread } = useThreads()
  const { runTask } = useAgent()
  // 任务循环内手势已过期，在此手势入口预申请当前页权限（尽力而为）
  void requestActivePagePermission()
  if (!currentThreadId.value) await createThread()
  const threadId = currentThreadId.value
  if (threadId) await runTask(text, threadId)
}

/**
 * 对一条非命令输入进行路由并分发执行
 * @param text 用户输入原文
 * @returns 本次采用的路由决策
 */
async function route(text: string): Promise<RouteDecision> {
  const content = text.trim()
  const { send } = useChat()
  const { getActiveModel } = useModels()

  const model = getActiveModel()
  // 无模型时不做分类，直接交给 send（其内部会给出"未选择模型"提示）
  if (!model) {
    const dec: RouteDecision = { route: 'chat', confidence: 1, reason: '未选择模型', source: 'fallback' }
    lastDecision.value = dec
    await send(content, 'chat')
    return dec
  }

  const decision = await classifyIntent(
    model,
    content,
    { recentContext: recentContext(), mcpKnowledgeOnline: mcpKnowledgeOnline() },
    AbortSignal.timeout(CLASSIFY_TIMEOUT_MS)
  )
  lastDecision.value = decision

  if (decision.route === 'agent') {
    await dispatchAgent(content)
  } else if (decision.route === 'web') {
    await requestSearchPermission()
    await send(content, 'web')
  } else {
    await send(content, decision.route)
  }
  return decision
}

/** 意图路由编排 composable */
export function useRouter() {
  return { route, lastDecision }
}

/** 显式指定车道分发（供 / 命令覆盖使用，跳过分类器） */
export async function dispatchRoute(text: string, target: Route): Promise<void> {
  const { send } = useChat()
  lastDecision.value = { route: target, confidence: 1, reason: '命令指定', source: 'command' }
  if (target === 'agent') {
    await dispatchAgent(text)
  } else if (target === 'web') {
    await requestSearchPermission()
    await send(text, 'web')
  } else {
    await send(text, target)
  }
}
