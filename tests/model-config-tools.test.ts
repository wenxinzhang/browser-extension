/**
 * 模型配置工具单元测试
 *
 * 覆盖聊天配置模型的四个工具：
 * - list_models：空列表提示；有配置时列出且不回显 apiKey 明文（仅 apiKeyFilled）
 * - configure_model：新增缺必填→提示；三项齐全→新增+默认值；首个自动主用；setPrimary；
 *   裸域名自动补 /v1；非法 provider 拒绝；修改命中只改提供字段；云端缺 Key 提示
 * - switch_model：命中→设主用+写 activeModelId；未命中→提示；停用→拒绝
 * - delete_model：命中→删除；删当前选中→清 activeModelId；未命中→提示
 *
 * 以内存 Map 桩替换 chrome.storage.local（与 memory 工具测试同法）。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { ModelConfig, Tool } from '../src/core/types'

const mem = new Map<string, unknown>()

beforeEach(() => {
  mem.clear()
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: mem.get(key) }),
        set: (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) mem.set(k, v)
          return Promise.resolve()
        }
      }
    }
  })
})

/** 取一个工具实例 */
async function tool(name: string): Promise<Tool> {
  const { modelConfigTools } = await import('../src/core/tools/modelConfigTools')
  return modelConfigTools.find((t) => t.name === name)!
}

/** 读当前存储里的模型列表 */
function stored(): ModelConfig[] {
  return (mem.get('ag_models') as ModelConfig[]) ?? []
}

/** 构造一条最小可用的现有模型（覆盖测试所需字段） */
function seed(partial: Partial<ModelConfig> = {}): ModelConfig {
  const now = new Date().toISOString()
  return {
    id: partial.id ?? 'm1',
    name: partial.name ?? 'DeepSeek',
    modelId: partial.modelId ?? 'deepseek-chat',
    provider: partial.provider ?? 'openai',
    source: partial.source ?? 'cloud',
    group: partial.group ?? 'general',
    apiKey: partial.apiKey ?? '',
    apiUrl: partial.apiUrl ?? 'https://api.deepseek.com/v1',
    maxContextLength: partial.maxContextLength ?? 128000,
    temperature: partial.temperature ?? 0.7,
    topP: partial.topP ?? 0.9,
    enabled: partial.enabled ?? true,
    primary: partial.primary ?? false,
    capabilities: partial.capabilities ?? {
      chat: true,
      codeGeneration: true,
      functionCalling: true,
      multimodal: false,
      longContext: true
    },
    timeout: partial.timeout ?? 120,
    retryCount: partial.retryCount ?? 3,
    createdAt: now,
    updatedAt: now
  }
}

describe('list_models', () => {
  it('无配置时提示如何新增', async () => {
    const r = await (await tool('list_models')).execute({})
    expect(r.isError).toBeFalsy()
    expect(r.content).toContain('还没有配置')
  })

  it('列出配置但不回显 apiKey 明文，仅标注是否已填', async () => {
    mem.set('ag_models', [seed({ apiKey: 'sk-secret-xyz', primary: true })])
    const r = await (await tool('list_models')).execute({})
    expect(r.content).not.toContain('sk-secret-xyz')
    expect(r.content).toContain('"apiKeyFilled": true')
  })
})

describe('configure_model 新增', () => {
  it('缺必填项时返回缺项提示，不落库', async () => {
    const r = await (await tool('configure_model')).execute({ provider: 'openai' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('API 地址')
    expect(r.content).toContain('模型标识')
    expect(stored()).toHaveLength(0)
  })

  it('非法 provider 视为缺失被拒绝', async () => {
    const r = await (await tool('configure_model')).execute({
      provider: 'foobar',
      apiUrl: 'https://x.com',
      modelId: 'm'
    })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('提供方')
    expect(stored()).toHaveLength(0)
  })

  it('三项齐全→新增成功，裸域名自动补 /v1，其余用默认值', async () => {
    const r = await (await tool('configure_model')).execute({
      provider: 'openai',
      apiUrl: 'https://api.deepseek.com',
      modelId: 'deepseek-chat'
    })
    expect(r.isError).toBeFalsy()
    const list = stored()
    expect(list).toHaveLength(1)
    expect(list[0].apiUrl).toBe('https://api.deepseek.com/v1')
    expect(list[0].name).toBe('deepseek-chat') // 名称缺省用标识
    expect(list[0].temperature).toBe(0.7)
    expect(list[0].maxContextLength).toBe(128000)
    expect(list[0].source).toBe('cloud')
    expect(list[0].primary).toBe(true) // 首个自动主用
    expect(mem.get('ag_preferences')).toMatchObject({ activeModelId: list[0].id })
  })

  it('云端新增后提示去设置页填 Key', async () => {
    const r = await (await tool('configure_model')).execute({
      provider: 'openai',
      apiUrl: 'https://api.deepseek.com',
      modelId: 'deepseek-chat'
    })
    expect(r.content).toContain('API Key')
  })

  it('ollama 新增为本地来源，不提示填 Key', async () => {
    const r = await (await tool('configure_model')).execute({
      provider: 'ollama',
      apiUrl: 'http://localhost:11434',
      modelId: 'qwen2'
    })
    expect(stored()[0].source).toBe('local')
    expect(r.content).not.toContain('API Key')
  })

  it('不接受 apiKey 参数（传了也不写入）', async () => {
    await (await tool('configure_model')).execute({
      provider: 'openai',
      apiUrl: 'https://api.deepseek.com',
      modelId: 'deepseek-chat',
      apiKey: 'sk-should-be-ignored'
    })
    expect(stored()[0].apiKey).toBe('')
  })
})

describe('configure_model 修改', () => {
  it('target 命中→只改提供的字段，其余保持', async () => {
    mem.set('ag_models', [seed({ temperature: 0.7, modelId: 'deepseek-chat' })])
    const r = await (await tool('configure_model')).execute({ target: 'DeepSeek', temperature: 1.2 })
    expect(r.isError).toBeFalsy()
    const m = stored()[0]
    expect(m.temperature).toBe(1.2)
    expect(m.modelId).toBe('deepseek-chat') // 未提供，保持
  })

  it('修改时按 target 名称匹配（大小写不敏感）', async () => {
    mem.set('ag_models', [seed({ name: 'Kimi', modelId: 'kimi-k2' })])
    const r = await (await tool('configure_model')).execute({ target: 'kimi', maxContextLength: 200000 })
    expect(r.isError).toBeFalsy()
    expect(stored()[0].maxContextLength).toBe(200000)
  })

  it('改 provider 为 claude 时，未传温度也按新上限重裁越界旧值', async () => {
    mem.set('ag_models', [seed({ provider: 'openai', temperature: 1.5 })])
    await (await tool('configure_model')).execute({ target: 'DeepSeek', provider: 'claude' })
    const m = stored()[0]
    expect(m.provider).toBe('claude')
    expect(m.temperature).toBe(1) // claude 上限 1，1.5 被重裁
  })

  it('retryCount:0（不重试）可被显式设置，不回退默认值', async () => {
    mem.set('ag_models', [seed({ retryCount: 3 })])
    await (await tool('configure_model')).execute({ target: 'DeepSeek', retryCount: 0 })
    expect(stored()[0].retryCount).toBe(0)
  })

  it('setPrimary 修改并设为主用，写 activeModelId', async () => {
    mem.set('ag_models', [seed({ id: 'a', primary: true }), seed({ id: 'b', name: 'Kimi', primary: false })])
    await (await tool('configure_model')).execute({ target: 'Kimi', setPrimary: true })
    const list = stored()
    expect(list.find((m) => m.id === 'b')!.primary).toBe(true)
    expect(list.find((m) => m.id === 'a')!.primary).toBe(false)
    expect(mem.get('ag_preferences')).toMatchObject({ activeModelId: 'b' })
  })
})

describe('switch_model', () => {
  it('命中→设为主用并写 activeModelId', async () => {
    mem.set('ag_models', [seed({ id: 'a', primary: true }), seed({ id: 'b', name: 'Kimi' })])
    const r = await (await tool('switch_model')).execute({ target: 'Kimi' })
    expect(r.isError).toBeFalsy()
    const list = stored()
    expect(list.find((m) => m.id === 'b')!.primary).toBe(true)
    expect(list.find((m) => m.id === 'a')!.primary).toBe(false)
    expect(mem.get('ag_preferences')).toMatchObject({ activeModelId: 'b' })
  })

  it('未命中→提示并列出现有', async () => {
    mem.set('ag_models', [seed({ name: 'DeepSeek' })])
    const r = await (await tool('switch_model')).execute({ target: '不存在的' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('DeepSeek')
  })

  it('停用的模型拒绝切换', async () => {
    mem.set('ag_models', [seed({ name: 'Kimi', enabled: false })])
    const r = await (await tool('switch_model')).execute({ target: 'Kimi' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('停用')
  })
})

describe('delete_model', () => {
  it('命中→删除', async () => {
    mem.set('ag_models', [seed({ id: 'a', name: 'DeepSeek' }), seed({ id: 'b', name: 'Kimi' })])
    const r = await (await tool('delete_model')).execute({ target: 'Kimi' })
    expect(r.isError).toBeFalsy()
    const list = stored()
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('DeepSeek')
  })

  it('删除当前选中模型→清空 activeModelId', async () => {
    mem.set('ag_models', [seed({ id: 'a', name: 'DeepSeek', primary: true })])
    mem.set('ag_preferences', { activeModelId: 'a' })
    await (await tool('delete_model')).execute({ target: 'DeepSeek' })
    expect(mem.get('ag_preferences')).toMatchObject({ activeModelId: null })
  })

  it('未命中→提示', async () => {
    mem.set('ag_models', [seed({ name: 'DeepSeek' })])
    const r = await (await tool('delete_model')).execute({ target: '不存在' })
    expect(r.isError).toBe(true)
  })
})
