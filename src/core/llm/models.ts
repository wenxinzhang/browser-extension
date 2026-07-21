/**
 * 拉取「可用模型列表」
 *
 * 面向设置页「填 Key + API 地址 → 拉取模型」的自动填充：按 provider 请求各自的模型清单端点，
 * 归一化为 RemoteModel[]（含上下文长度、多模态/推理能力等元信息），供 UI 下拉选择与自动回填。
 * 只发一次 GET、不流式；超时封顶 20s、不重试（连不通要快速诚实反馈，别默默重试拖住用户）。
 */
import type { ModelConfig } from '../types'
import { fetchWithRetry } from './sse'

/** 归一化后的远端模型条目（各家字段差异在解析层抹平） */
export interface RemoteModel {
  /** 模型标识（回填到 modelId） */
  id: string
  /** 展示名（provider 提供时用于下拉副标题） */
  label?: string
  /** 最大上下文长度（token，provider 提供时用于回填 maxContextLength） */
  contextLength?: number
  /** 是否支持多模态（图像/视频等）输入 */
  multimodal?: boolean
  /** 是否支持推理/思考 */
  reasoning?: boolean
}

/** OpenAI 兼容 /models 的单条最小结构（Moonshot/DeepSeek 等在此基础上扩展能力标记） */
interface OpenAIModelItem {
  id?: string
  context_length?: number
  supports_image_in?: boolean
  supports_video_in?: boolean
  supports_reasoning?: boolean
}

/** 解析 OpenAI 兼容端点（openai/ollama/moonshot/deepseek…）的模型清单 */
function parseOpenAIModels(json: unknown): RemoteModel[] {
  const data = (json as { data?: OpenAIModelItem[] })?.data
  if (!Array.isArray(data)) return []
  return data
    .filter((m): m is OpenAIModelItem => typeof m?.id === 'string')
    .map((m) => {
      // 标准 OpenAI /models 不含能力字段，仅 Moonshot/DeepSeek 等扩展了 supports_*。
      // 无字段时返回 undefined（而非 false），避免回填阶段用臆测值覆盖用户已勾选的能力。
      const hasVisionField = 'supports_image_in' in m || 'supports_video_in' in m
      return {
        id: m.id as string,
        contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
        multimodal: hasVisionField ? m.supports_image_in === true || m.supports_video_in === true : undefined,
        reasoning: 'supports_reasoning' in m ? m.supports_reasoning === true : undefined
      }
    })
}

/** 解析 Anthropic /models（无上下文长度字段，Claude 系一律视为多模态） */
function parseClaudeModels(json: unknown): RemoteModel[] {
  const data = (json as { data?: Array<{ id?: string; display_name?: string }> })?.data
  if (!Array.isArray(data)) return []
  return data
    .filter((m) => typeof m?.id === 'string')
    .map((m) => ({
      id: m.id as string,
      label: typeof m.display_name === 'string' ? m.display_name : undefined,
      multimodal: true
    }))
}

/** 解析 Gemini /models（name 形如 "models/gemini-…"，取末段作 id） */
function parseGeminiModels(json: unknown): RemoteModel[] {
  const data = (json as { models?: Array<{ name?: string; displayName?: string; inputTokenLimit?: number }> })?.models
  if (!Array.isArray(data)) return []
  return data
    .filter((m) => typeof m?.name === 'string')
    .map((m) => {
      const id = String(m.name).replace(/^models\//, '')
      return {
        id,
        label: typeof m.displayName === 'string' ? m.displayName : undefined,
        contextLength: typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : undefined,
        // Gemini /models 无显式多模态标记，只能按名推断：命中现代多模态系列才置 true，
        // 否则留 undefined（不臆测为 false 覆盖用户设置）。
        multimodal: /vision|gemini-(1\.5|2|3)/i.test(id) ? true : undefined
      }
    })
}

/** 构造各 provider 的模型清单请求（URL + 鉴权头）；pageToken 供 Gemini 翻页 */
function buildRequest(config: ModelConfig, pageToken?: string): { url: string; headers: Record<string, string> } {
  const base = config.apiUrl.replace(/\/$/, '')
  const key = config.apiKey ?? ''
  switch (config.provider) {
    case 'claude':
      return {
        url: `${base}/models`,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      }
    case 'gemini': {
      // Gemini 用 query 传 key，端点为 /models，分页用 pageToken
      const qs = new URLSearchParams({ key, pageSize: '200' })
      if (pageToken) qs.set('pageToken', pageToken)
      return { url: `${base}/models?${qs.toString()}`, headers: {} }
    }
    case 'ollama':
    case 'openai':
    default:
      return { url: `${base}/models`, headers: { Authorization: `Bearer ${key}` } }
  }
}

/** 发一次 GET 并解析为 JSON；20s 超时、不重试；非 2xx 或非 JSON 抛错 */
async function fetchJson(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
  const resp = await fetchWithRetry(
    url,
    { method: 'GET', headers: { 'Content-Type': 'application/json', ...headers } },
    { timeoutSec: 20, retryCount: 0, signal }
  )
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`拉取模型列表失败（${resp.status}）：${detail.slice(0, 300) || resp.statusText}`)
  }
  return resp.json().catch(() => {
    throw new Error('模型列表响应不是合法 JSON')
  })
}

/** 按 provider 选解析器 */
function parseByProvider(config: ModelConfig, json: unknown): RemoteModel[] {
  switch (config.provider) {
    case 'claude':
      return parseClaudeModels(json)
    case 'gemini':
      return parseGeminiModels(json)
    default:
      return parseOpenAIModels(json)
  }
}

/**
 * 拉取该配置账号下可用的模型列表。
 * 只需 apiUrl（云端还需 apiKey）；发一次 GET，20s 超时、不重试。
 * @param config 模型配置（用其 provider/apiUrl/apiKey）
 * @param signal 可选中断信号
 * @returns 归一化后的模型列表（按 id 去重、字典序）
 * @throws 请求失败或响应非 2xx 时抛出（含状态码与响应片段）
 */
export async function listModels(config: ModelConfig, signal?: AbortSignal): Promise<RemoteModel[]> {
  if (!config.apiUrl.trim()) throw new Error('请先填写 API 地址')

  const collected: RemoteModel[] = []
  // 仅 Gemini 分页；其余 provider 单页返回。页数封顶 10，防异常 token 造成死循环。
  let pageToken: string | undefined
  for (let page = 0; page < 10; page++) {
    const { url, headers } = buildRequest(config, pageToken)
    const json = await fetchJson(url, headers, signal)
    collected.push(...parseByProvider(config, json))
    const next = config.provider === 'gemini' ? (json as { nextPageToken?: string })?.nextPageToken : undefined
    if (!next) break
    pageToken = next
  }

  // 按 id 去重后字典序，便于下拉查找
  const seen = new Set<string>()
  const unique = collected.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
  return unique.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * 规范化 API 地址：用户只填裸域名（无路径）时按 provider 自动补版本段
 * （gemini→/v1beta，其余→/v1）；已带任意路径则原样保留，尊重用户显式输入。
 * 无法解析为合法 URL 时仅去尾部斜杠兜底，不强行改写。
 *
 * 置于 core 层供设置页（useModelSettings）与聊天配置工具（modelConfigTools）共用，
 * 保证「不用加 /v1」的补全规则两处一致。
 * @param url 用户输入的地址
 * @param provider 该模型的 provider（决定补哪个版本段）
 */
export function normalizeApiUrl(url: string, provider: ModelConfig['provider']): string {
  const trimmed = url.trim().replace(/\/+$/, '')
  if (!trimmed) return trimmed
  let u: URL
  try {
    u = new URL(trimmed)
  } catch {
    return trimmed
  }
  // 已有路径段（/v1、/v1beta、自建网关前缀等）视为用户已指定，不再补
  if (u.pathname && u.pathname !== '/') return trimmed
  const seg = provider === 'gemini' ? '/v1beta' : '/v1'
  return `${u.origin}${seg}`
}
