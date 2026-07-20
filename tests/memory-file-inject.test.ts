/**
 * 记忆中心文件注入单元测试（buildMemoryFileContext）
 *
 * 覆盖修复的根因：记忆中心的启用文件此前从未进入对话上下文。验证：
 * - 只注入 enabled && allowModelRead 的文件
 * - 云端模型时额外要求 allowCloudModel
 * - 按类型优先级（soul>user>…）排序
 * - 空内容/无合格文件返回 null
 * 以内存 Map 桩替换 chrome.storage.local，并预置 seeded 标记使 ensureSeeded 短路。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { MemoryFile, MemoryFileType, MemoryPermission } from '../src/core/types'

const mem = new Map<string, unknown>()

beforeEach(() => {
  mem.clear()
  // 预置 seeded 标记，避免 listFiles 在空库时注入演示种子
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
    }
  })
})

/** 造一个记忆文件；perm 覆盖默认全放行权限 */
function file(
  name: string,
  type: MemoryFileType,
  content: string,
  opts: { enabled?: boolean; perm?: Partial<MemoryPermission> } = {}
): MemoryFile {
  const now = Date.now()
  const permissions: MemoryPermission = {
    readableRoleIds: [],
    editableRoleIds: [],
    agentIds: [],
    projectIds: [],
    skillIds: [],
    allowModelRead: true,
    allowModelWrite: false,
    requireConfirmation: true,
    allowExport: true,
    allowCloudModel: true,
    recordHitLogs: true,
    ...opts.perm
  }
  return {
    id: name,
    name,
    description: '',
    type,
    content,
    enabled: opts.enabled ?? true,
    currentVersion: 'v1.0.0',
    riskLevel: 'L1',
    sensitivity: 'internal',
    permissions,
    relatedMemoryIds: [],
    createdAt: now,
    updatedAt: now
  }
}

async function build(opts: { cloudModel: boolean }) {
  const { buildMemoryFileContext } = await import('../src/core/memory/memoryCore')
  return buildMemoryFileContext(opts)
}

describe('buildMemoryFileContext', () => {
  it('无文件时返回 null', async () => {
    mem.set('ag_memory_files', [])
    expect(await build({ cloudModel: false })).toBeNull()
  })

  it('注入启用文件内容，含标题与引导语', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '角色：全栈工程师')])
    const text = await build({ cloudModel: false })
    expect(text).toContain('user.md')
    expect(text).toContain('全栈工程师')
    expect(text).toContain('长期记忆文件')
  })

  it('停用文件不注入', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '角色：全栈工程师', { enabled: false })])
    expect(await build({ cloudModel: false })).toBeNull()
  })

  it('allowModelRead=false 不注入', async () => {
    mem.set('ag_memory_files', [
      file('user.md', 'user', '角色：全栈工程师', { perm: { allowModelRead: false } })
    ])
    expect(await build({ cloudModel: false })).toBeNull()
  })

  it('云端模型：allowCloudModel=false 的文件被排除，本地模型不受限', async () => {
    mem.set('ag_memory_files', [
      file('secret.md', 'custom', '机密事实', { perm: { allowCloudModel: false } })
    ])
    expect(await build({ cloudModel: true })).toBeNull()
    expect(await build({ cloudModel: false })).toContain('机密事实')
  })

  it('按类型优先级排序：soul 在 user 之前', async () => {
    mem.set('ag_memory_files', [
      file('user.md', 'user', 'U内容'),
      file('soul.md', 'soul', 'S内容')
    ])
    const text = (await build({ cloudModel: false })) ?? ''
    expect(text.indexOf('soul.md')).toBeLessThan(text.indexOf('user.md'))
  })

  it('空内容文件被跳过', async () => {
    mem.set('ag_memory_files', [file('empty.md', 'custom', '   ')])
    expect(await build({ cloudModel: false })).toBeNull()
  })

  it('超长 soul.md 不独占预算，user.md 仍能进（截断形式）', async () => {
    // soul 恒排最高优先级；内容远超预算。修复前它会吃满整个预算并 break，user.md 一字进不去。
    mem.set('ag_memory_files', [
      file('soul.md', 'soul', 'S'.repeat(20000)),
      file('user.md', 'user', '角色：全栈工程师；昵称：福星')
    ])
    const text = (await build({ cloudModel: false })) ?? ''
    expect(text).toContain('soul.md')
    expect(text).toContain('user.md')
    // user.md 短，应完整进入
    expect(text).toContain('福星')
    // soul.md 被截断标记
    expect(text).toContain('内容过长已截断')
  })

  it('单个超长文件（无后续文件）可用满预算', async () => {
    mem.set('ag_memory_files', [file('soul.md', 'soul', 'S'.repeat(20000))])
    const text = (await build({ cloudModel: false })) ?? ''
    expect(text).toContain('soul.md')
    expect(text).toContain('内容过长已截断')
    // 单文件时用满预算（约 6000），远多于半预算 3000
    expect(text.length).toBeGreaterThan(4000)
  })
})
