/**
 * OpenAI 兼容 provider 请求体单元测试
 *
 * 回归锁定：请求体必须带 max_tokens。
 * 背景 bug：经"OpenAI 格式→Claude 后端"代理转发时，缺 max_tokens 会被上游回 422
 * （表现为代理包装的 bad_response_status_code），导致每条消息都无回复。
 * 纯逻辑：stub 全局 fetch 捕获请求体，不触真实网络。
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { chatOpenAI } from '../src/core/llm/openai'
import { DEFAULT_MAX_TOKENS } from '../src/core/llm/sse'
import type { ModelConfig } from '../src/core/types'

/** 构造一个最小可用的 OpenAI provider 模型配置 */
function cfg(over: Partial<ModelConfig> = {}): ModelConfig {
  return {
    id: 'm1',
    name: 'test',
    modelId: 'claude-opus-4-8',
    provider: 'openai',
    source: 'cloud',
    group: 'general',
    apiKey: 'sk-test',
    apiUrl: 'https://ai.example.com/v1',
    maxContextLength: 128000,
    temperature: 0.7,
    topP: 0.9,
    enabled: true,
    primary: true,
    capabilities: { chat: true, code: true, tools: true, vision: false, longText: true },
    timeout: 0,
    retryCount: 0,
    ...over
  }
}

/** 造一个只回一个 [DONE] 的 SSE 流响应 */
function doneResponse(): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'))
      controller.close()
    }
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

/** 消费 generator 到结束（本测试只关心请求体，不关心产出） */
async function drain(gen: AsyncGenerator<unknown>): Promise<void> {
  for await (const _ of gen) void _
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('chatOpenAI 请求体', () => {
  it('必带 max_tokens（回归：缺失会被 Claude 代理回 422）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(doneResponse())
    vi.stubGlobal('fetch', fetchMock)

    await drain(chatOpenAI(cfg(), [{ id: '1', role: 'user', content: 'hi', createdAt: 0 }], {}))

    expect(fetchMock).toHaveBeenCalledOnce()
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.max_tokens).toBe(DEFAULT_MAX_TOKENS)
    // 端点与基本字段
    expect(fetchMock.mock.calls[0][0]).toBe('https://ai.example.com/v1/chat/completions')
    expect(body.model).toBe('claude-opus-4-8')
    expect(body.stream).toBe(true)
    // 无工具时不带 tools 字段
    expect(body.tools).toBeUndefined()
  })

  it('启用工具时 tools 与 max_tokens 同时下发', async () => {
    const fetchMock = vi.fn().mockResolvedValue(doneResponse())
    vi.stubGlobal('fetch', fetchMock)

    await drain(
      chatOpenAI(cfg(), [{ id: '1', role: 'user', content: 'hi', createdAt: 0 }], {
        tools: [
          {
            name: 'update_memory',
            description: '更新记忆',
            parameters: { type: 'object', properties: {}, required: [] }
          }
        ]
      })
    )

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.max_tokens).toBe(DEFAULT_MAX_TOKENS)
    expect(body.tools).toHaveLength(1)
    expect(body.tools[0]).toEqual({
      type: 'function',
      function: {
        name: 'update_memory',
        description: '更新记忆',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    })
  })
})
