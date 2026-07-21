/**
 * 对话发送 composable
 *
 * 用 Agent Loop 驱动：组装消息 → 跑工具循环（调模型/执行工具/回灌）→ 事件流更新 UI → 落库。
 * 支持停止、重新生成、总结本页；对话结束后按轮次后台抽取长期记忆。
 */
import { ref } from 'vue'
import type { Message, Skill } from '../../core/types'
import { runAgentLoop, type AgentEvent } from '../../core/agent-loop'
import { SYSTEM_PROMPT, ROUTE_PROMPTS } from '../../core/llm/prompt'
import { parseStream, parseFinal } from '../../core/llm/suggest'
import { newId } from '../../core/util/id'
import { classifyError } from '../../core/util/errors'
import { listMemory, buildMemoryContext } from '../../core/memory/longterm'
import { recordMemoryRetrieval, buildMemoryFileContext } from '../../core/memory/memoryService'
import { extractMemories, EXTRACT_TURN_THRESHOLD } from '../../core/memory/extract'
import { getPreferences } from '../../core/store/settings'
import { registerTools, toToolDefs } from '../../core/tools/registry'
import { builtinTools } from '../../core/tools/builtin'
import { memoryTools } from '../../core/tools/memoryTools'
import { modelConfigTools } from '../../core/tools/modelConfigTools'
import { initToolGate, filterToolDefs } from '../../core/tools/toolGate'
import { requestActivePagePermission } from '../../core/browser/state'
import { filterToolsByRoute } from '../../core/router/laneTools'
import type { Route } from '../../core/router/types'
import { useThreads } from './useThreads'
import { useModels } from './useModels'
import { usePageContext } from './usePageContext'

/** 是否正在生成回复 */
const generating = ref(false)
/** 最近一次对话错误（供 UI 展示） */
const chatError = ref<string | null>(null)
/** 当前生成的中断控制器 */
let controller: AbortController | null = null

/** 待用户确认的高风险工具（null 表示无待确认） */
const pendingToolConfirm = ref<{ name: string; riskLevel: string; needsApproval: boolean } | null>(null)
/** 工具确认的 resolve 回调 */
let toolConfirmResolver: ((ok: boolean) => void) | null = null

/**
 * 高风险工具确认回调（供 Agent Loop 调用）：挂起 UI 等用户抉择
 * @param info 工具确认信息
 */
function confirmTool(info: { name: string; riskLevel: string; needsApproval: boolean }): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    pendingToolConfirm.value = info
    toolConfirmResolver = resolve
  })
}

/** 用户对待确认工具作出抉择（true 放行 / false 取消） */
function resolveToolConfirm(ok: boolean): void {
  pendingToolConfirm.value = null
  const r = toolConfirmResolver
  toolConfirmResolver = null
  r?.(ok)
}

// 内置工具在模块加载时注册一次（技能/ MCP 工具在各自阶段注册）
registerTools([...builtinTools, ...memoryTools, ...modelConfigTools])
// 初始化工具启停闸门：读取 ag_tools 并订阅变更，使停用即时生效
void initToolGate()

/**
 * 组装本轮请求的系统消息（基础提示 + 记忆中心文件 + 扁平长期记忆 + 页面上下文）
 *
 * 两条记忆通道并行注入：记忆中心的启用文件（画像/事实/规则，如 user.md）整体带入，
 * 扁平偏好条目（ag_memory）按相关度带入。记忆文件注入受目标模型来源约束（云端模型
 * 需文件允许上云）。
 */
async function buildSystemMessages(
  query: string,
  model: Parameters<typeof runAgentLoop>[0],
  route: Route
): Promise<Message[]> {
  const { buildPageContextText } = usePageContext()
  const now = Date.now()
  const list: Message[] = [{ id: newId(), role: 'system', content: SYSTEM_PROMPT, createdAt: now }]

  // 车道附加提示：knowledge/web 引导优先走对应检索工具（chat/agent 无附加）
  if (route === 'knowledge' || route === 'web') {
    list.push({ id: newId(), role: 'system', content: ROUTE_PROMPTS[route], createdAt: now })
  }

  // 记忆中心文件（画像/事实/规则）——此前从未注入，是"记忆不生效"的根因。
  // 目标模型为云端时，仅注入允许上云的文件。读取失败不阻断对话。
  // 用本轮实际发起请求的 model（driveLoop 的入参快照），而非重新 getActiveModel()——
  // 后者跨上下文同步，若生成期间用户在设置页切换模型会与真正收到内容的模型脱节。
  const cloudModel = model.source === 'cloud'
  const fileText = await buildMemoryFileContext({ cloudModel }).catch(() => null)
  if (fileText) list.push({ id: newId(), role: 'system', content: fileText, createdAt: now })

  const memoryText = buildMemoryContext(query, await listMemory())
  if (memoryText) list.push({ id: newId(), role: 'system', content: memoryText, createdAt: now })

  // 记忆中心命中埋点（best-effort，不阻断对话；供命中率统计）
  void recordMemoryRetrieval(query).catch(() => undefined)

  const pageText = buildPageContextText()
  if (pageText) list.push({ id: newId(), role: 'system', content: pageText, createdAt: now })

  return list
}

/**
 * 发送一条用户消息，用 Agent Loop 处理（含工具循环），流式更新 UI
 * @param text 用户输入文本
 * @param route 路由车道（默认 chat；决定注入提示与工具子集）
 */
async function send(text: string, route: Route = 'chat'): Promise<void> {
  const content = text.trim()
  if (!content || generating.value) return

  const { currentThreadId, createThread, appendMessage } = useThreads()
  const { getActiveModel } = useModels()

  const model = getActiveModel()
  if (!model) {
    chatError.value = '未选择模型，请先到设置里配置并选择一个模型。'
    return
  }

  if (!currentThreadId.value) await createThread()
  const threadId = currentThreadId.value
  if (!threadId) return

  chatError.value = null

  // 在用户手势仍有效时预申请当前页 host 权限：循环里调用 read_page 时手势早已过期，
  // 无法再弹授权框。尽力而为，被拒不阻断（真正需要时 read_page 会给出可操作提示）。
  void requestActivePagePermission()

  // route 盖到 user 消息，供 regenerate 沿用原车道重放（非 chat 才存，避免无谓字段）
  const userMsg: Message = {
    id: newId(),
    role: 'user',
    content,
    route: route !== 'chat' ? route : undefined,
    createdAt: Date.now()
  }
  await appendMessage(threadId, userMsg)

  generating.value = true
  controller = new AbortController()

  try {
    await driveLoop(model, threadId, content, route)
    // 一轮完整问答结束后，按轮次阈值后台抽取长期记忆（不阻塞、失败静默）
    void maybeExtractMemories(threadId, [...useThreads().messages.value])
  } catch (e) {
    const classified = classifyError(e, '对话请求')
    // 主动中断不算错误，不提示
    if (classified.kind !== 'aborted') chatError.value = classified.message
  } finally {
    generating.value = false
    controller = null
  }
}

/** 一次循环运行期间的可变状态 */
interface LoopState {
  threadId: string
  /** 当前正在流式填充的 assistant 消息（无则为 null） */
  live: Message | null
  /** 当前 assistant 步的原始累计文本（含建议标记，未剥离） */
  raw: string
  /** 本轮路由车道（用于给 assistant 消息盖章，供 UI 徽标） */
  route: Route
}

/** 仅当用户仍在查看目标会话时，把某条消息的最新状态刷进内存列表 */
function refresh(threadId: string, msg: Message): void {
  const { currentThreadId, messages } = useThreads()
  if (currentThreadId.value !== threadId) return
  messages.value = messages.value.map((m) => (m.id === msg.id ? { ...msg } : m))
}

/**
 * 处理文本增量：首块时创建 assistant 消息，其后剥离建议标记流式显示
 * @param state 循环状态
 * @param delta 文本增量
 */
async function handleText(state: LoopState, delta: string): Promise<void> {
  const { appendMessage } = useThreads()
  if (!state.live) {
    // 仅非 chat 车道盖章，chat 不展示徽标
    const route = state.route !== 'chat' ? state.route : undefined
    state.live = { id: newId(), role: 'assistant', content: '', route, createdAt: Date.now() }
    state.raw = ''
    await appendMessage(state.threadId, state.live)
  }
  state.raw += delta
  state.live.content = parseStream(state.raw).content
  refresh(state.threadId, state.live)
}

/**
 * 定稿一步的 assistant 消息：最终答复解析建议，中间步保留工具调用
 * @param state 循环状态
 * @param evMsg Agent Loop 给出的完整 assistant 消息
 */
async function finalizeAssistant(state: LoopState, evMsg: Message): Promise<void> {
  const { appendMessage, persistMessage } = useThreads()
  const isFinal = !evMsg.toolCalls?.length
  const raw = state.raw || evMsg.content

  if (state.live) {
    if (isFinal) {
      const parsed = parseFinal(raw)
      state.live.content = parsed.content
      state.live.suggestions = parsed.suggestions.length ? parsed.suggestions : undefined
    } else {
      state.live.content = raw
      state.live.toolCalls = evMsg.toolCalls
    }
    refresh(state.threadId, state.live)
    await persistMessage(state.threadId, state.live)
  } else if (evMsg.content || evMsg.toolCalls?.length) {
    // 无文本流（模型直接发起工具调用）：按事件消息落库，非 chat 车道盖章
    const msg: Message = { ...evMsg, route: state.route !== 'chat' ? state.route : undefined }
    if (isFinal) {
      const parsed = parseFinal(evMsg.content)
      msg.content = parsed.content
      msg.suggestions = parsed.suggestions.length ? parsed.suggestions : undefined
    }
    await appendMessage(state.threadId, msg)
  }
  state.live = null
  state.raw = ''
}

/**
 * 追加一条工具结果消息（回灌上下文 + UI 渲染卡片）
 * @param state 循环状态
 * @param toolName 工具名
 * @param callId 对应工具调用 ID
 * @param result 执行结果
 */
async function addToolMessage(
  state: LoopState,
  ev: Extract<AgentEvent, { type: 'tool-result' }>
): Promise<void> {
  const { appendMessage } = useThreads()
  const msg: Message = {
    id: newId(),
    role: 'tool',
    content: ev.result.content,
    toolCallId: ev.callId,
    toolName: ev.toolName,
    card: ev.result.card,
    isError: ev.result.isError,
    createdAt: Date.now()
  }
  await appendMessage(state.threadId, msg)
}

/**
 * 驱动 Agent Loop：以当前会话历史为上下文跑工具循环，按事件流更新 UI
 * @param model 模型配置
 * @param threadId 目标会话 ID
 * @param query 本轮用户输入（用于记忆检索）
 * @param route 路由车道（决定注入提示与工具子集）
 */
async function driveLoop(
  model: Parameters<typeof runAgentLoop>[0],
  threadId: string,
  query: string,
  route: Route
): Promise<void> {
  const { messages } = useThreads()
  const systemMsgs = await buildSystemMessages(query, model, route)
  const base = [...systemMsgs, ...messages.value]
  const state: LoopState = { threadId, live: null, raw: '', route }
  // 能力前置校验：模型声明不支持函数调用时，直接纯聊天，省去必然失败的带 tools 首次请求
  const supportsTools = model.capabilities?.functionCalling !== false
  // 先过 toolGate 停用过滤，再按车道子集化（停用/非本车道工具都不下发给模型）
  const tools = supportsTools ? filterToolsByRoute(route, filterToolDefs(toToolDefs())) : []

  try {
    await consumeLoop(model, base, state, tools)
  } catch (e) {
    // 能力兜底：即便模型声明支持，实际带 tools 开局即失败且尚未产出任何内容
    // → 去掉 tools 重试纯聊天，并提示（与前置校验互补，覆盖声明与实际不符的情况）
    const aborted = (e as Error)?.name === 'AbortError'
    if (!aborted && tools.length > 0 && !state.live && messages.value.every((m) => m.role !== 'tool')) {
      chatError.value = '当前模型可能不支持工具调用，已降级为纯聊天。'
      await consumeLoop(model, base, { threadId, live: null, raw: '', route }, [])
    } else {
      throw e
    }
  }
}

/**
 * 消费一次 Agent Loop 事件流，按事件更新 UI
 * @param model 模型配置
 * @param base 起始消息
 * @param state 循环状态
 * @param tools 工具定义（空数组则纯聊天）
 */
async function consumeLoop(
  model: Parameters<typeof runAgentLoop>[0],
  base: Message[],
  state: LoopState,
  tools: ReturnType<typeof toToolDefs>
): Promise<void> {
  const { persistMessage } = useThreads()
  try {
    for await (const ev of runAgentLoop(model, base, {
      signal: controller!.signal,
      tools,
      sessionId: state.threadId,
      confirmTool
    })) {
      if (ev.type === 'text') await handleText(state, ev.delta)
      else if (ev.type === 'assistant-message') await finalizeAssistant(state, ev.message)
      else if (ev.type === 'tool-result') await addToolMessage(state, ev)
    }
  } finally {
    // 中断/异常时把已流式产出但未定稿的内容落库，避免刷新丢失；
    // 正常结束时 state.live 已被 finalizeAssistant 置空，不会重复落库
    if (state.live) await persistMessage(state.threadId, state.live)
  }
}

/**
 * 达到轮次阈值时后台抽取长期记忆（best-effort，失败静默，不阻塞主对话）
 * @param threadId 来源会话 ID
 * @param snapshot 当前消息快照
 */
async function maybeExtractMemories(threadId: string, snapshot: Message[]): Promise<void> {
  try {
    const prefs = await getPreferences()
    if (!prefs.autoExtractMemory) return

    const userTurns = snapshot.filter((m) => m.role === 'user').length
    if (userTurns === 0 || userTurns % EXTRACT_TURN_THRESHOLD !== 0) return

    const { getActiveModel } = useModels()
    const model = getActiveModel()
    if (!model) return

    const existing = await listMemory()
    await extractMemories(model, snapshot, threadId, existing, new AbortController().signal)
  } catch {
    // 抽取失败不影响主对话，静默
  }
}

/** 停止当前生成 */
function stop(): void {
  controller?.abort()
  // 若正卡在工具确认，取消它，避免挂起的 Promise 泄漏
  if (toolConfirmResolver) resolveToolConfirm(false)
}

/** 重新生成最后一条回复：删掉最后一轮的用户消息及其后回复，沿用原车道用其内容重发 */
async function regenerate(): Promise<void> {
  if (generating.value) return
  const { messages, truncateFrom } = useThreads()
  const lastUser = [...messages.value].reverse().find((m) => m.role === 'user')
  if (!lastUser) return

  const text = lastUser.content
  // 沿用原车道（user 消息上盖的 route）；缺省回退 chat
  const route = lastUser.route ?? 'chat'
  await truncateFrom(lastUser.id)
  await send(text, route)
}

/** 总结当前网页：先附加页面内容，再发送总结指令 */
async function summarizePage(): Promise<void> {
  if (generating.value) return
  const { attachPage, pageError } = usePageContext()
  const content = await attachPage()
  if (!content) {
    chatError.value = pageError.value ?? '无法读取当前网页'
    return
  }
  await send('请总结这个网页的主要内容，提炼要点。')
}

/**
 * 触发一个技能：按其上下文需求附加页面/选中文本，再以技能模板作为指令发送
 * @param skill 技能定义
 */
async function runSkill(skill: Skill): Promise<void> {
  if (generating.value) return
  const prompt = skill.promptTemplate.trim()
  if (!prompt) {
    chatError.value = '该技能未配置提示词'
    return
  }
  // 需要页面/选中上下文时先附加（附加后由 buildPageContextText 注入）
  if (skill.context === 'page' || skill.context === 'selection') {
    const { attachPage, pageError } = usePageContext()
    const content = await attachPage()
    if (!content) {
      chatError.value = pageError.value ?? '无法读取当前网页'
      return
    }
    if (skill.context === 'selection' && !content.selection) {
      chatError.value = '请先在网页上选中要处理的文本，再触发该技能'
      return
    }
  }
  await send(prompt)
}

/** 对话发送 composable */
export function useChat() {
  return {
    generating,
    chatError,
    send,
    stop,
    regenerate,
    summarizePage,
    runSkill,
    pendingToolConfirm,
    resolveToolConfirm
  }
}
