/**
 * Ollama provider（本地模型）
 *
 * Ollama 暴露 OpenAI 兼容端点（/v1/chat/completions），故直接复用 OpenAI 适配实现。
 * 本地服务通常无需密钥，chatOpenAI 发送的 Authorization 头会被忽略，不影响调用。
 * 独立成文件便于后续按 Ollama 原生 /api/chat 差异化扩展。
 */
import type { Message, ModelConfig } from '../types'
import type { ChatDelta, ChatOptions } from './index'
import { chatOpenAI } from './openai'

/**
 * Ollama 流式对话（走 OpenAI 兼容路径）
 * @param config 模型配置（endpoint 指向 Ollama 的 /v1）
 * @param messages 对话消息
 * @param options 选项（中断信号、工具定义）
 */
export function chatOllama(
  config: ModelConfig,
  messages: Message[],
  options: ChatOptions
): AsyncGenerator<ChatDelta, void, unknown> {
  // apiKey 缺省给占位值，避免部分兼容层因空 Bearer 报错
  const effective: ModelConfig = { ...config, apiKey: config.apiKey || 'ollama' }
  return chatOpenAI(effective, messages, options)
}
