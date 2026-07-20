/**
 * 模型配置迁移单元测试
 *
 * 覆盖 migrateModel：把旧结构（id/name/provider/source/endpoint/apiKey/model 七字段）
 * 无损升级为新结构（含 modelId/apiUrl/group/capabilities/温度/超时等）。
 * 这是 S1 破坏性数据模型改造的兜底保障：旧用户数据读出即可用、不丢字段、不崩。
 */
import { describe, it, expect } from 'vitest'
import { migrateModel, type LegacyModelConfig } from '../src/core/store/settings'

describe('migrateModel', () => {
  it('旧结构模型无损升级：endpoint→apiUrl、model→modelId 并补齐新字段', () => {
    const legacy: LegacyModelConfig = {
      id: 'm1',
      name: 'deepseek',
      provider: 'openai',
      source: 'cloud',
      endpoint: 'https://api.deepseek.com/v1',
      apiKey: 'sk-xxx',
      model: 'deepseek-chat'
    }
    const m = migrateModel(legacy, 0)

    // 字段重命名回填
    expect(m.modelId).toBe('deepseek-chat')
    expect(m.apiUrl).toBe('https://api.deepseek.com/v1')
    // 保留原值
    expect(m.id).toBe('m1')
    expect(m.name).toBe('deepseek')
    expect(m.apiKey).toBe('sk-xxx')
    // 新字段补默认
    expect(m.group).toBe('general')
    expect(m.enabled).toBe(true)
    expect(m.temperature).toBe(0.7)
    expect(m.topP).toBe(0.9)
    expect(m.timeout).toBe(120)
    expect(m.retryCount).toBe(3)
    expect(m.capabilities.chat).toBe(true)
    expect(m.capabilities.functionCalling).toBe(true)
    // 首个模型回填为主用
    expect(m.primary).toBe(true)
    expect(m.createdAt).toBeTruthy()
  })

  it('非首个旧模型 primary 回填为 false', () => {
    const legacy: LegacyModelConfig = { id: 'm2', name: 'x', provider: 'openai', model: 'gpt-4o' }
    expect(migrateModel(legacy, 1).primary).toBe(false)
  })

  it('ollama 缺 source 时按 provider 推断为 local', () => {
    const legacy: LegacyModelConfig = { id: 'm3', name: 'llama', provider: 'ollama', model: 'llama3' }
    const m = migrateModel(legacy, 0)
    expect(m.source).toBe('local')
    // 本地模型默认关闭多模态
    expect(m.capabilities.multimodal).toBe(false)
  })

  it('新结构模型再次迁移保持幂等（不覆盖已有新字段）', () => {
    const already = migrateModel({ id: 'm4', name: 'c', provider: 'claude', model: 'claude-3-5' }, 0)
    const again = migrateModel(already, 0)
    expect(again.modelId).toBe(already.modelId)
    expect(again.apiUrl).toBe(already.apiUrl)
    expect(again.temperature).toBe(already.temperature)
    expect(again.primary).toBe(already.primary)
  })

  it('缺 provider 时兜底为 openai，缺 model/endpoint 得空串不抛错', () => {
    const m = migrateModel({ id: 'm5', name: 'bare' }, 0)
    expect(m.provider).toBe('openai')
    expect(m.modelId).toBe('')
    expect(m.apiUrl).toBe('')
  })
})
