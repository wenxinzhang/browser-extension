/**
 * update_memory 工具单元测试
 *
 * 验证智能体维护长期记忆文件的写入工具：
 * - 只允许白名单文件（user.md / soul.md），其余拒绝
 * - 空内容拒绝（不空写覆盖）
 * - 文件不存在 / 已停用 / 未开启 allowModelWrite → 拒绝并给出提示
 * - 正常写入走 saveContent，版本号递增（v1.1.0 → v1.1.1）
 * - 继承内容安全校验：含疑似密钥被拦截
 *
 * 以内存 Map 桩替换 chrome.storage.local；测试环境无 IndexedDB，写版本/审计走 .catch
 * 静默不影响返回。预置 seeded 标记短路 ensureSeeded。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { MemoryFile, MemoryFileType, MemoryPermission } from '../src/core/types'

const mem = new Map<string, unknown>()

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
    // notifyUpdated 会调用；提供空实现避免抛错
    runtime: { sendMessage: () => Promise.resolve() }
  })
})

function file(
  name: string,
  type: MemoryFileType,
  content: string,
  opts: { enabled?: boolean; perm?: Partial<MemoryPermission>; version?: string } = {}
): MemoryFile {
  const now = Date.now()
  const permissions: MemoryPermission = {
    readableRoleIds: [],
    editableRoleIds: [],
    agentIds: [],
    projectIds: [],
    skillIds: [],
    allowModelRead: true,
    allowModelWrite: true,
    requireConfirmation: false,
    allowExport: true,
    allowCloudModel: true,
    recordHitLogs: true,
    ...opts.perm
  }
  return {
    id: `id-${name}`,
    name,
    description: '',
    type,
    content,
    enabled: opts.enabled ?? true,
    currentVersion: opts.version ?? 'v1.1.0',
    riskLevel: 'L1',
    sensitivity: 'internal',
    permissions,
    relatedMemoryIds: [],
    createdAt: now,
    updatedAt: now
  }
}

async function runTool(args: Record<string, unknown>) {
  const { memoryTools } = await import('../src/core/tools/memoryTools')
  const tool = memoryTools.find((t) => t.name === 'update_memory')!
  return tool.execute(args)
}

describe('update_memory 工具', () => {
  it('白名单外的文件被拒绝', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '旧内容')])
    const r = await runTool({ file: 'memory.md', content: '新内容' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('只能更新')
  })

  it('空内容被拒绝，不覆盖', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '旧内容')])
    const r = await runTool({ file: 'user.md', content: '   ' })
    expect(r.isError).toBe(true)
    // 存储内容未被改动
    const files = mem.get('ag_memory_files') as MemoryFile[]
    expect(files[0].content).toBe('旧内容')
  })

  it('文件不存在被拒绝', async () => {
    mem.set('ag_memory_files', [])
    const r = await runTool({ file: 'user.md', content: '新内容' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('不存在')
  })

  it('文件已停用被拒绝', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '旧内容', { enabled: false })])
    const r = await runTool({ file: 'user.md', content: '新内容' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('停用')
  })

  it('未开启 allowModelWrite 被拒绝并提示去权限设置（迁移后用户主动关闭的场景）', async () => {
    // 置迁移标记，模拟一次性迁移已完成、用户之后主动关闭写入——此时应尊重用户选择而拒绝。
    mem.set('ag_memory_write_migrated_v1', true)
    mem.set('ag_memory_files', [
      file('user.md', 'user', '旧内容', { perm: { allowModelWrite: false } })
    ])
    const r = await runTool({ file: 'user.md', content: '新内容' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('权限设置')
  })

  it('正常写入：内容覆盖且版本号递增', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '旧内容', { version: 'v1.1.0' })])
    const r = await runTool({ file: 'user.md', content: '角色：全栈工程师；昵称：福星', summary: '记录昵称' })
    expect(r.isError).toBeFalsy()
    expect(r.content).toContain('v1.1.1')
    const files = mem.get('ag_memory_files') as MemoryFile[]
    expect(files[0].content).toBe('角色：全栈工程师；昵称：福星')
    expect(files[0].currentVersion).toBe('v1.1.1')
  })

  it('soul.md 同样可写（智能体自维护）', async () => {
    mem.set('ag_memory_files', [file('soul.md', 'soul', '旧身份')])
    const r = await runTool({ file: 'soul.md', content: '新身份设定' })
    expect(r.isError).toBeFalsy()
    const files = mem.get('ag_memory_files') as MemoryFile[]
    expect(files[0].content).toBe('新身份设定')
  })

  it('含疑似密钥的内容被安全校验拦截', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', '旧内容')])
    const r = await runTool({ file: 'user.md', content: '我的 key 是 sk-abcdef0123456789ABCD' })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('写入记忆失败')
    // 未落盘
    const files = mem.get('ag_memory_files') as MemoryFile[]
    expect(files[0].content).toBe('旧内容')
  })

  it('老数据经 update_memory 前会被迁移放开写权限（allowModelWrite:false→可写）', async () => {
    // 复现截图里的报错场景：老用户 user.md 建于开关引入前，仍锁 allowModelWrite:false。
    mem.set('ag_memory_files', [
      file('user.md', 'user', '旧内容', { perm: { allowModelWrite: false, requireConfirmation: true } })
    ])
    const r = await runTool({ file: 'user.md', content: '新内容-福星' })
    // 迁移在 listFiles 内发生，写入应当成功而非被"未开启写入"拦截
    expect(r.isError).toBeFalsy()
    const files = mem.get('ag_memory_files') as MemoryFile[]
    expect(files[0].content).toBe('新内容-福星')
    expect(files[0].permissions.allowModelWrite).toBe(true)
    expect(files[0].permissions.requireConfirmation).toBe(false)
    expect(mem.get('ag_memory_write_migrated_v1')).toBe(true)
  })
})

describe('listFiles 写权限迁移', () => {
  it('soul/user 的 allowModelWrite:false 被一次性提升为 true', async () => {
    mem.set('ag_memory_files', [
      file('soul.md', 'soul', 'S', { perm: { allowModelWrite: false } }),
      file('user.md', 'user', 'U', { perm: { allowModelWrite: false } }),
      file('memory.md', 'project', 'M', { perm: { allowModelWrite: false } })
    ])
    const { listFiles } = await import('../src/core/memory/memoryCore')
    const files = await listFiles()
    expect(files.find((f) => f.name === 'soul.md')!.permissions.allowModelWrite).toBe(true)
    expect(files.find((f) => f.name === 'user.md')!.permissions.allowModelWrite).toBe(true)
    // 非自维护文件不受影响
    expect(files.find((f) => f.name === 'memory.md')!.permissions.allowModelWrite).toBe(false)
  })

  it('迁移只执行一次：迁移后用户再手动关闭不会被复位', async () => {
    mem.set('ag_memory_files', [file('user.md', 'user', 'U', { perm: { allowModelWrite: false } })])
    const { listFiles } = await import('../src/core/memory/memoryCore')
    await listFiles() // 首次迁移 → true，置标记
    // 模拟用户之后主动关闭写入
    const cur = mem.get('ag_memory_files') as MemoryFile[]
    cur[0] = { ...cur[0], permissions: { ...cur[0].permissions, allowModelWrite: false } }
    mem.set('ag_memory_files', cur)
    const again = await listFiles()
    // 已迁移标记在，尊重用户选择，不再强制提升
    expect(again.find((f) => f.name === 'user.md')!.permissions.allowModelWrite).toBe(false)
  })
})
