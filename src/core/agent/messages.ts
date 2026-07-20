/**
 * 任务上下文消息管理
 *
 * 维护智能体任务执行期间的消息列表：系统提示、任务目标、逐步的浏览器状态与
 * 动作结果。按数量预算裁剪历史（保留系统与任务目标 + 最近若干步），控制 token。
 */
import type { BrowserState, Message } from '../types'
import { newId } from '../util/id'

/** 保留的最近步骤消息条数（超出则裁剪最早的过程消息） */
const MAX_RECENT_MESSAGES = 24

/** 把浏览器状态格式化为可读文本（供模型理解当前页面） */
export function formatBrowserState(state: BrowserState): string {
  const tabs = state.tabs
    .map((t) => `  - [${t.id}]${t.active ? '(当前)' : ''} ${t.title} ${t.url}`)
    .join('\n')
  const els = state.elements.length
    ? state.elements.map((e) => `  [${e.index}] <${e.tag}:${e.type}> ${e.text}`).join('\n')
    : '  （当前页未识别到可交互元素）'
  return [
    `当前页面：${state.title}`,
    `网址：${state.url}`,
    `打开的标签页：\n${tabs}`,
    `可交互元素（编号仅本步有效）：\n${els}`
  ].join('\n')
}

/** 任务上下文消息管理器 */
export class MessageManager {
  /** 固定头部消息（系统提示 + 任务目标），不参与裁剪 */
  private head: Message[] = []
  /** 过程消息（浏览器状态、动作结果等），超预算时裁剪最早的 */
  private body: Message[] = []

  /**
   * @param systemPrompt 系统提示
   * @param taskPrompt 用户任务目标
   */
  constructor(systemPrompt: string, taskPrompt: string) {
    const now = Date.now()
    this.head = [
      { id: newId(), role: 'system', content: systemPrompt, createdAt: now },
      { id: newId(), role: 'user', content: `任务目标：${taskPrompt}`, createdAt: now }
    ]
  }

  /** 追加一条过程消息 */
  add(role: Message['role'], content: string): void {
    this.body.push({ id: newId(), role, content, createdAt: Date.now() })
    this.trim()
  }

  /** 追加当前浏览器状态作为观察 */
  addBrowserState(state: BrowserState): void {
    this.add('user', formatBrowserState(state))
  }

  /** 裁剪过程消息，只保留最近若干条 */
  private trim(): void {
    if (this.body.length > MAX_RECENT_MESSAGES) {
      this.body = this.body.slice(this.body.length - MAX_RECENT_MESSAGES)
    }
  }

  /** 导出当前完整消息列表（头部 + 过程） */
  toMessages(): Message[] {
    return [...this.head, ...this.body]
  }
}
