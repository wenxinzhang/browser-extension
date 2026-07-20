/**
 * 划词解释 —— 内容脚本 ↔ Service Worker 端口协议
 *
 * 内容脚本运行在网页上下文，无法直接调用 LLM 适配层；通过 runtime 长连接端口
 * 把「选中文本 + 追问历史」转给后台代理，后台解析当前模型、流式回传解释增量。
 */

/** 端口名（chrome.runtime.connect 用） */
export const EXPLAIN_PORT = 'ag-explain'

/** 单轮对话消息（精简，仅解释框内部使用） */
export interface ExplainTurn {
  role: 'user' | 'assistant'
  content: string
}

/** 内容脚本 → 后台：请求解释/追问 */
export interface ExplainRequest {
  type: 'ask'
  /** 选中的原始文本 */
  selection: string
  /** 来源页标题（供模型参考） */
  title: string
  /** 来源页 URL（供模型参考） */
  url: string
  /** 追问历史（不含本轮，本轮问题在 followup 里；首轮为空数组） */
  history: ExplainTurn[]
  /** 追问内容（首轮解释为空串，表示「解释这段选中」） */
  followup: string
}

/** 后台 → 内容脚本：流式增量 */
export interface ExplainDelta {
  type: 'delta'
  content: string
}

/** 后台 → 内容脚本：本轮结束 */
export interface ExplainDone {
  type: 'done'
}

/** 后台 → 内容脚本：出错 */
export interface ExplainError {
  type: 'error'
  message: string
}

/** 后台回传给内容脚本的消息联合类型 */
export type ExplainResponse = ExplainDelta | ExplainDone | ExplainError
