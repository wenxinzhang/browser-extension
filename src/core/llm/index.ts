/**
 * 模型适配层 —— 统一入口
 *
 * 对上层暴露统一的 chat() 流式对话接口，内部按 provider 分发到具体实现。
 * 支持纯文本流式（P1）与工具调用 function calling（P4）：
 * 文本增量走 delta.content，模型发起的工具调用在流末以 delta.toolCalls 整体给出。
 */
import type { Message, ModelConfig, ToolCall, JSONSchema } from '../types'
import { chatOpenAI } from './openai'
import { chatClaude } from './claude'
import { chatGemini } from './gemini'
import { chatOllama } from './ollama'

/** 供模型 function calling 的工具定义 */
export interface ToolDef {
  name: string
  description: string
  parameters: JSONSchema
}

/** 流式对话的增量块：文本片段与/或聚合完成的工具调用 */
export interface ChatDelta {
  /** 本次新增的文本片段（无文本时为空串） */
  content: string
  /** 流结束时聚合完成的工具调用（仅在模型请求调用工具时出现一次） */
  toolCalls?: ToolCall[]
}

/** chat 调用选项 */
export interface ChatOptions {
  /** 中断信号 */
  signal?: AbortSignal
  /** 可供模型调用的工具定义（为空则纯聊天） */
  tools?: ToolDef[]
}

/**
 * 与模型进行流式对话，逐块产出文本增量；如启用工具且模型请求调用，
 * 在流末产出一个含 toolCalls 的增量块。
 * @param config 模型配置（provider/apiUrl/apiKey/modelId 等）
 * @param messages 对话消息列表（含 system/user/assistant/tool）
 * @param options 选项（中断信号、工具定义）
 */
export function chat(
  config: ModelConfig,
  messages: Message[],
  options: ChatOptions = {}
): AsyncGenerator<ChatDelta, void, unknown> {
  switch (config.provider) {
    case 'claude':
      return chatClaude(config, messages, options)
    case 'gemini':
      return chatGemini(config, messages, options)
    case 'ollama':
      return chatOllama(config, messages, options)
    case 'openai':
    default:
      return chatOpenAI(config, messages, options)
  }
}
