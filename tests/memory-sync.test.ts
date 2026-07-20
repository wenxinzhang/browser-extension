/**
 * 技能/工具清单 → 记忆文件自动同步单元测试（memorySync）
 *
 * 覆盖：
 * - 同步后 skill-memory.md / tool-memory.md 内容含各条目名称与说明，按启用/停用分组
 * - 幂等：同一清单二次同步不再写入（内容无变化）
 * - 目标文件不存在时静默跳过、不重建
 * 以内存 Map 桩替换 chrome.storage.local；db（IndexedDB）整体 mock 为 no-op。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { SkillConfig, ToolConfig } from '../src/core/types'

const mem = new Map<string, unknown>()

vi.mock('../src/core/store/db', () => ({
  putMemoryVersion: () => Promise.resolve(),
  listMemoryVersions: () => Promise.resolve([]),
  deleteMemoryVersions: () => Promise.resolve(),
  putMemoryChangeLog: () => Promise.resolve(),
  listMemoryChangeLogs: () => Promise.resolve([]),
  deleteMemoryChangeLogs: () => Promise.resolve(),
  deleteMemoryHitLogs: () => Promise.resolve(),
  listPendingMemories: () => Promise.resolve([]),
  deletePendingMemory: () => Promise.resolve(),
  putPendingMemory: () => Promise.resolve()
}))

beforeEach(() => {
  mem.clear()
  mem.set('ag_memory_seeded', true)
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: mem.get(key) }),
        set: (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) mem.set(k, v)
          return Promise.resolve()
        }
      }
    },
    runtime: { sendMessage: () => Promise.resolve() }
  })
})

/** 预置一个记忆文件到内存库（仅填同步逻辑关心的字段，其余给合理默认） */
function seedFile(id: string, name: string, content = ''): void {
  const now = Date.now()
  const files = (mem.get('ag_memory_files') as unknown[]) ?? []
  files.push({
    id,
    name,
    description: '',
    type: 'skill',
    content,
    enabled: true,
    currentVersion: 'v1.0.0',
    riskLevel: 'L1',
    sensitivity: 'internal',
    permissions: {
      readableRoleIds: [], editableRoleIds: [], agentIds: [], projectIds: [], skillIds: [],
      allowModelRead: true, allowModelWrite: false, requireConfirmation: false,
      allowExport: true, allowCloudModel: true, recordHitLogs: true
    },
    relatedMemoryIds: [],
    createdAt: now,
    updatedAt: now
  })
  mem.set('ag_memory_files', files)
}

/** 造一个技能（仅同步关心的字段） */
function skill(name: string, description: string, enabled = true, builtin = false): SkillConfig {
  return { name, description, enabled, builtin } as unknown as SkillConfig
}

/** 造一个工具（仅同步关心的字段） */
function tool(name: string, description: string, enabled = true, category = 'browser'): ToolConfig {
  return { name, description, enabled, category } as unknown as ToolConfig
}

async function readContent(name: string): Promise<string> {
  const files = (mem.get('ag_memory_files') as Array<{ name: string; content: string }>) ?? []
  return files.find((f) => f.name === name)?.content ?? ''
}

describe('syncSkillMemory', () => {
  it('写入名称+说明，按启用/停用分组', async () => {
    seedFile('f1', 'skill-memory.md')
    const { syncSkillMemory } = await import('../src/core/memory/memorySync')
    const wrote = await syncSkillMemory([
      skill('网页摘要', '总结当前页面'),
      skill('危险清理', '删除文件', false)
    ])
    expect(wrote).toBe(true)
    const c = await readContent('skill-memory.md')
    expect(c).toContain('网页摘要')
    expect(c).toContain('总结当前页面')
    expect(c).toContain('## 可用')
    expect(c).toContain('## 已停用（当前不可调用）')
    expect(c).toContain('危险清理')
  })

  it('内容无变化时二次同步跳过（幂等）', async () => {
    seedFile('f1', 'skill-memory.md')
    const { syncSkillMemory } = await import('../src/core/memory/memorySync')
    const skills = [skill('网页摘要', '总结当前页面')]
    expect(await syncSkillMemory(skills)).toBe(true)
    expect(await syncSkillMemory(skills)).toBe(false)
  })

  it('目标文件不存在时跳过、不重建', async () => {
    // 未预置 skill-memory.md
    const { syncSkillMemory } = await import('../src/core/memory/memorySync')
    expect(await syncSkillMemory([skill('网页摘要', '总结当前页面')])).toBe(false)
    expect(await readContent('skill-memory.md')).toBe('')
  })

  it('超长说明被截断，不超过上限', async () => {
    seedFile('f1', 'skill-memory.md')
    const { syncSkillMemory } = await import('../src/core/memory/memorySync')
    await syncSkillMemory([skill('长描述', 'x'.repeat(1000))])
    const c = await readContent('skill-memory.md')
    expect(c).toContain('…')
    // 单条说明截断到 300 字符，正文不应含 400 连续 x
    expect(c).not.toContain('x'.repeat(400))
  })

  it('并发同步串行化：两次重叠调用只写一版', async () => {
    seedFile('f1', 'skill-memory.md')
    const { syncSkillMemory } = await import('../src/core/memory/memorySync')
    const skills = [skill('网页摘要', '总结当前页面')]
    // 不 await 第一个即发起第二个，制造重叠；串行化后仅首个写入，次个读到最新内容判定无变化
    const [a, b] = await Promise.all([syncSkillMemory(skills), syncSkillMemory(skills)])
    expect([a, b].filter(Boolean)).toHaveLength(1)
  })
})

describe('syncToolMemory', () => {
  it('写入工具名称+说明，分类作标签', async () => {
    seedFile('t1', 'tool-memory.md')
    const { syncToolMemory } = await import('../src/core/memory/memorySync')
    const wrote = await syncToolMemory([tool('open_tab', '打开新标签页', true, 'browser')])
    expect(wrote).toBe(true)
    const c = await readContent('tool-memory.md')
    expect(c).toContain('open_tab')
    expect(c).toContain('打开新标签页')
    expect(c).toContain('browser')
  })
})
