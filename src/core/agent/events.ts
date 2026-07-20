/**
 * 智能体任务事件
 *
 * Executor 执行任务过程中向 UI 发出的事件流：步骤开始、思考、动作、动作结果、
 * 请求用户介入、任务完成/失败。UI 据此实时渲染步骤过程视图。
 * 与 agent-loop.ts 的 AgentEvent（纯对话工具循环）区分，这里面向多步浏览器任务。
 */
import type { AgentAction, AgentRole, AgentStep, PlaybookHit } from '../types'

/** 任务执行事件 */
export type TaskEvent =
  | { type: 'step-start'; stepId: string; agent: AgentRole }
  // 规划前命中并注入 Planner 的剧本经验（任务级、非某一步）；无命中则不发此事件
  | { type: 'playbook-hit'; hits: PlaybookHit[] }
  | { type: 'thinking'; stepId: string; agent: AgentRole; text: string }
  | { type: 'action'; stepId: string; action: AgentAction }
  | { type: 'action-result'; stepId: string; result: string; isError: boolean }
  // 步骤落定为终态（success/error）：携带完整步骤，UI 据此把该步从"进行中"翻面。
  // planner/validator/navigator-done 三类步骤不发 action-result，全靠此事件收尾终态。
  | { type: 'step-end'; step: AgentStep }
  | { type: 'ask-user'; stepId: string; reason: string }
  | { type: 'task-done'; result: string }
  | { type: 'task-failed'; reason: string }

/** 事件监听器 */
export type TaskEventListener = (event: TaskEvent) => void

/** 轻量事件分发器 */
export class TaskEventBus {
  private listeners = new Set<TaskEventListener>()

  /** 订阅事件，返回取消订阅函数 */
  on(listener: TaskEventListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** 发出一个事件 */
  emit(event: TaskEvent): void {
    for (const l of this.listeners) l(event)
  }
}
