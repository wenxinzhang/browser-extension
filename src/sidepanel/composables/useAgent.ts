/**
 * 智能体任务 composable
 *
 * 驱动 AgentExecutor：解析按智能体分配的模型 → 订阅事件流维护响应式步骤 →
 * 暴露运行/暂停/继续/停止与危险动作确认。任务与步骤持久化到 IndexedDB。
 */
import { ref } from 'vue'
import type { AgentAction, AgentStep, ModelConfig, PlaybookHit, Task } from '../../core/types'
import { AgentExecutor, type AgentModels } from '../../core/agent/executor'
import type { TaskEvent } from '../../core/agent/events'
import { getModels, getPreferences, resolveActiveModel } from '../../core/store/settings'
import { putTask, putTaskStep } from '../../core/store/db'
import { newId } from '../../core/util/id'
import { initToolGate } from '../../core/tools/toolGate'
import { captureFromTask } from '../../core/agent/playbook/capture'

// 初始化工具启停闸门（幂等）：任务编排路径也须遵守工具停用状态
void initToolGate()

/** 当前任务（null 表示无进行中/查看中的任务） */
const task = ref<Task | null>(null)
/** 当前任务的步骤列表（响应式，实时追加） */
const steps = ref<AgentStep[]>([])
/** 本次任务命中并注入 Planner 的剧本（响应式，供任务视图标注"参考剧本"） */
const playbookHits = ref<PlaybookHit[]>([])
/** 是否有任务正在运行 */
const running = ref(false)
/** 是否已暂停 */
const paused = ref(false)
/** 待用户确认的危险动作（null 表示无待确认） */
const pendingConfirm = ref<{ action: AgentAction; reason: string } | null>(null)
/** 任务错误信息 */
const taskError = ref<string | null>(null)

/** 当前执行器实例 */
let executor: AgentExecutor | null = null
/** 危险动作确认的 resolve 回调 */
let confirmResolver: ((ok: boolean) => void) | null = null

/**
 * 解析按智能体分配的模型：优先用偏好中的分配，缺失回退到当前默认模型
 * @throws 无任何可用模型时
 */
async function resolveModels(): Promise<AgentModels> {
  const [list, prefs] = await Promise.all([getModels(), getPreferences()])
  const enabled = list.filter((m) => m.enabled !== false)
  // 默认模型走统一兜底链（显式选中 → 主用 → 首个已启用），见 resolveActiveModel；
  // 否则「配了模型但没手动 /model 选过」时 active 为 null，会误报"未选择模型"。
  const active = resolveActiveModel(list, prefs.activeModelId)
  // 各智能体（planner/navigator/validator）优先用偏好里的分配，缺失回退到默认模型。
  // 分配可能指向已停用模型：仅在已启用列表中查，查不到再回退，避免用到停用模型。
  const pick = (id: string | null): ModelConfig | null =>
    enabled.find((m) => m.id === id) ?? active
  const planner = pick(prefs.agentModels.planner)
  const navigator = pick(prefs.agentModels.navigator)
  const validator = pick(prefs.agentModels.validator)
  if (!planner || !navigator || !validator) {
    throw new Error('未选择模型，请先到设置里配置并选择一个模型。')
  }
  return { planner, navigator, validator }
}

/** 把一个步骤合并进响应式列表（存在则更新，否则追加） */
function upsertStep(step: AgentStep): void {
  const idx = steps.value.findIndex((s) => s.id === step.id)
  if (idx >= 0) {
    steps.value = steps.value.map((s) => (s.id === step.id ? step : s))
  } else {
    steps.value = [...steps.value, step]
  }
  if (task.value) void putTaskStep(task.value.id, step)
}

/** 处理执行器事件，更新响应式步骤与任务状态 */
function handleEvent(ev: TaskEvent): void {
  const now = Date.now()
  if (ev.type === 'step-start') {
    upsertStep({ id: ev.stepId, agent: ev.agent, thinking: '', status: 'running', createdAt: now })
  } else if (ev.type === 'playbook-hit') {
    playbookHits.value = ev.hits
  } else if (ev.type === 'thinking') {
    const cur = steps.value.find((s) => s.id === ev.stepId)
    if (cur) upsertStep({ ...cur, thinking: ev.text })
  } else if (ev.type === 'action') {
    const cur = steps.value.find((s) => s.id === ev.stepId)
    if (cur) upsertStep({ ...cur, action: ev.action })
  } else if (ev.type === 'action-result') {
    const cur = steps.value.find((s) => s.id === ev.stepId)
    if (cur) upsertStep({ ...cur, result: ev.result, status: ev.isError ? 'error' : 'success' })
  } else if (ev.type === 'step-end') {
    // 步骤终态：权威记录直接覆盖，把 planner/validator/navigator-done 从"进行中"翻面
    upsertStep(ev.step)
  } else if (ev.type === 'task-done') {
    finalizeTask('done', ev.result)
    // 任务成功：把本次成功轨迹捕获为待确认剧本草稿（best-effort，不阻塞 UI）
    if (task.value) {
      const { id, prompt } = task.value
      void captureFromTask(prompt, steps.value, id).catch(() => undefined)
    }
  } else if (ev.type === 'task-failed') {
    finalizeTask('failed', ev.reason)
  }
}

/** 收尾任务：更新状态并落库 */
function finalizeTask(status: 'done' | 'failed', result: string): void {
  if (!task.value) return
  const updated: Task = { ...task.value, status, result, updatedAt: Date.now() }
  task.value = updated
  void putTask(updated)
}

/**
 * 下达并运行一个任务
 * @param prompt 任务目标
 * @param threadId 所属会话 ID
 */
async function runTask(prompt: string, threadId: string): Promise<void> {
  if (running.value) return
  taskError.value = null

  let models: AgentModels
  try {
    models = await resolveModels()
  } catch (e) {
    taskError.value = (e as Error)?.message ?? '无法解析模型'
    return
  }

  const prefs = await getPreferences()
  const now = Date.now()
  const newTask: Task = {
    id: newId(), prompt, status: 'running', threadId, createdAt: now, updatedAt: now
  }
  task.value = newTask
  steps.value = []
  playbookHits.value = []
  await putTask(newTask)

  executor = new AgentExecutor()
  const off = executor.bus.on(handleEvent)
  running.value = true
  paused.value = false

  try {
    await executor.run(prompt, { models, prefs, confirm: requestConfirm })
  } catch (e) {
    taskError.value = (e as Error)?.message ?? '任务执行失败'
    finalizeTask('failed', taskError.value)
  } finally {
    off()
    running.value = false
    paused.value = false
    pendingConfirm.value = null
    confirmResolver = null
    executor = null
  }
}

/** 危险动作确认：暴露待确认项，等待用户决定 */
function requestConfirm(action: AgentAction): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    pendingConfirm.value = { action, reason: `即将执行高风险操作：${action.name}` }
    confirmResolver = resolve
  })
}

/** 用户对危险动作作出确认 */
function resolveConfirm(ok: boolean): void {
  pendingConfirm.value = null
  confirmResolver?.(ok)
  confirmResolver = null
}

/** 暂停当前任务 */
function pause(): void {
  executor?.pause()
  paused.value = true
}

/** 继续当前任务 */
function resume(): void {
  executor?.resume()
  paused.value = false
}

/** 停止当前任务 */
function stop(): void {
  executor?.stop()
}

/** 清空当前任务视图（回到对话） */
function clearTask(): void {
  if (running.value) return
  task.value = null
  steps.value = []
  playbookHits.value = []
  taskError.value = null
}

/** 智能体任务 composable */
export function useAgent() {
  return {
    task, steps, playbookHits, running, paused, pendingConfirm, taskError,
    runTask, pause, resume, stop, resolveConfirm, clearTask
  }
}
