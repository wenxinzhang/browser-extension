/**
 * 云端备份编排单元测试（cloudBackup）
 *
 * mock memoryService.listFiles 与 githubClient.commitFiles；backupConfig 走真实实现，
 * 以内存 Map 桩替换 chrome.storage.local。覆盖：
 * - hashContent：稳定性 + 目标敏感（换目标即变）+ 内容长度并入
 * - runPush：成功落 lastResult/lastPushAt；内容不变二次跳过；失败不写 lastPushAt；缺凭据报错
 */
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest'

const mem = new Map<string, unknown>()

vi.mock('../src/core/memory/memoryService', () => ({
  listFiles: vi.fn(() => Promise.resolve([])),
  saveContent: vi.fn(() => Promise.resolve()),
  createFile: vi.fn(() => Promise.resolve())
}))

vi.mock('../src/core/backup/githubClient', async () => {
  const actual = await vi.importActual<typeof import('../src/core/backup/githubClient')>(
    '../src/core/backup/githubClient'
  )
  return {
    ...actual,
    commitFiles: vi.fn(() => Promise.resolve('SHA123')),
    getFileContent: vi.fn(() => Promise.resolve(null))
  }
})

import { listFiles, saveContent, createFile } from '../src/core/memory/memoryService'
import { commitFiles, getFileContent } from '../src/core/backup/githubClient'
import {
  runPush,
  hashContent,
  collectCloudFiles,
  buildRestorePlan,
  applyRestore,
  RestorePrecheckError
} from '../src/core/backup/cloudBackup'
import { getBackupConfig } from '../src/core/backup/backupConfig'

/** 造一个记忆文件（仅填备份关心的字段） */
function file(name: string, content: string): unknown {
  return { id: name, name, content, type: 'custom', enabled: true }
}

/** 预置一份可用的 GitHub 配置到内存库 */
function seedConfig(patch: Record<string, unknown> = {}): void {
  mem.set('ag_backup_config', {
    github: {
      enabled: true,
      auth: { kind: 'pat', token: 'ghp_test', login: 'me' },
      owner: 'me',
      repo: 'r',
      branch: 'main',
      dir: 'ag-memory-backup',
      intervalValue: 1,
      intervalUnit: 'day',
      lastPushAt: null,
      lastResult: null,
      ...patch
    }
  })
}

beforeEach(() => {
  vi.clearAllMocks() // 清掉上一个用例的 mock 调用计数（实现随后重设）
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
  ;(listFiles as Mock).mockResolvedValue([
    file('soul.md', 'S'),
    file('user.md', 'U'),
    file('skill-memory.md', 'K'),
    file('tool-memory.md', 'T'),
    file('memory.md', 'M') // 本地文件，不应被收集
  ])
  ;(commitFiles as Mock).mockResolvedValue('SHA123')
})

describe('collectCloudFiles', () => {
  it('只收集 4 个云端文件，按固定顺序，排除 memory.md', async () => {
    const files = await collectCloudFiles()
    expect(files.map((f) => f.name)).toEqual(['soul.md', 'user.md', 'skill-memory.md', 'tool-memory.md'])
  })
})

describe('hashContent', () => {
  it('相同目标与内容 → 相同哈希（稳定）', async () => {
    const files = [{ name: 'a.md', content: 'x' }]
    expect(await hashContent('t', files)).toBe(await hashContent('t', files))
  })

  it('目标不同 → 哈希不同（换仓库/目录即失效）', async () => {
    const files = [{ name: 'a.md', content: 'x' }]
    expect(await hashContent('me/r1#main:d', files)).not.toBe(await hashContent('me/r2#main:d', files))
  })

  it('内容长度并入，避免边界拼接歧义', async () => {
    const h1 = await hashContent('t', [{ name: 'a.md', content: 'xy' }])
    const h2 = await hashContent('t', [{ name: 'a.md', content: 'x' }])
    expect(h1).not.toBe(h2)
  })
})

describe('runPush', () => {
  it('成功：提交并落 lastResult(ok) 与 lastPushAt', async () => {
    seedConfig()
    const r = await runPush()
    expect(r.ok).toBe(true)
    expect(r.fileCount).toBe(4)
    expect(r.commitSha).toBe('SHA123')
    expect(commitFiles).toHaveBeenCalledOnce()
    const cfg = await getBackupConfig()
    expect(cfg.github.lastResult?.ok).toBe(true)
    expect(cfg.github.lastPushAt).toBe(r.at)
    expect(cfg.github.lastResult?.contentHash).toBeTruthy()
  })

  it('内容不变二次调用：跳过、不再提交', async () => {
    seedConfig()
    await runPush()
    ;(commitFiles as Mock).mockClear()
    const r2 = await runPush()
    expect(r2.skipped).toBe(true)
    expect(r2.ok).toBe(true)
    expect(commitFiles).not.toHaveBeenCalled()
  })

  it('force=true：即使内容不变也强制提交', async () => {
    seedConfig()
    await runPush()
    ;(commitFiles as Mock).mockClear()
    const r2 = await runPush({ force: true })
    expect(r2.skipped).toBeUndefined()
    expect(commitFiles).toHaveBeenCalledOnce()
  })

  it('提交失败：lastResult.ok=false 且不更新 lastPushAt', async () => {
    seedConfig()
    ;(commitFiles as Mock).mockRejectedValue(new Error('boom'))
    const r = await runPush()
    expect(r.ok).toBe(false)
    expect(r.error).toContain('boom')
    const cfg = await getBackupConfig()
    expect(cfg.github.lastPushAt).toBeNull()
    expect(cfg.github.lastResult?.ok).toBe(false)
  })

  it('未连接 GitHub：直接报错，不调用提交', async () => {
    seedConfig({ auth: null })
    const r = await runPush()
    expect(r.ok).toBe(false)
    expect(r.error).toContain('尚未连接')
    expect(commitFiles).not.toHaveBeenCalled()
  })

  it('缺 owner/repo：报错', async () => {
    seedConfig({ owner: '' })
    const r = await runPush()
    expect(r.ok).toBe(false)
    expect(r.error).toContain('仓库')
  })
})

describe('buildRestorePlan', () => {
  it('远端存在的文件纳入计划，changed/localExists 判定正确，远端 null 跳过', async () => {
    seedConfig()
    // soul 远端与本地不同；user 远端存在但本地也有且相同；skill 远端无；tool 远端有本地无
    ;(listFiles as Mock).mockResolvedValue([
      file('soul.md', 'LOCAL_S'),
      file('user.md', 'SAME_U')
    ])
    ;(getFileContent as Mock).mockImplementation((_t, _o, _r, _b, path: string) => {
      if (path.endsWith('soul.md')) return Promise.resolve('REMOTE_S')
      if (path.endsWith('user.md')) return Promise.resolve('SAME_U')
      if (path.endsWith('skill-memory.md')) return Promise.resolve(null)
      if (path.endsWith('tool-memory.md')) return Promise.resolve('REMOTE_T')
      return Promise.resolve(null)
    })

    const plan = await buildRestorePlan()
    const names = plan.items.map((i) => i.name)
    expect(names).toEqual(['soul.md', 'user.md', 'tool-memory.md']) // skill 被跳过
    const soul = plan.items.find((i) => i.name === 'soul.md')!
    expect(soul.changed).toBe(true)
    expect(soul.localExists).toBe(true)
    const user = plan.items.find((i) => i.name === 'user.md')!
    expect(user.changed).toBe(false)
    const tool = plan.items.find((i) => i.name === 'tool-memory.md')!
    expect(tool.localExists).toBe(false)
    expect(tool.changed).toBe(true)
  })

  it('未连接抛 RestorePrecheckError', async () => {
    seedConfig({ auth: null })
    await expect(buildRestorePlan()).rejects.toBeInstanceOf(RestorePrecheckError)
  })
})

describe('applyRestore', () => {
  it('选中的已存在文件走 saveContent、新增文件走 createFile，未选跳过', async () => {
    const plan = {
      at: Date.now(),
      items: [
        { name: 'soul.md', localExists: true, changed: true, remoteContent: 'R1', localContent: 'L1', localFileId: 'id-soul' },
        { name: 'tool-memory.md', localExists: false, changed: true, remoteContent: 'R2', localContent: '' },
        { name: 'user.md', localExists: true, changed: true, remoteContent: 'R3', localContent: 'L3', localFileId: 'id-user' }
      ]
    }
    const results = await applyRestore(plan, new Set(['soul.md', 'tool-memory.md']))
    expect(results.map((r) => r.name)).toEqual(['soul.md', 'tool-memory.md'])
    expect(results.every((r) => r.ok)).toBe(true)
    expect(saveContent).toHaveBeenCalledWith('id-soul', 'R1', '从 GitHub 恢复')
    expect(createFile).toHaveBeenCalledWith(expect.objectContaining({ name: 'tool-memory.md', content: 'R2', type: 'tool' }))
    // user.md 未选中，不应触发
    expect(saveContent).not.toHaveBeenCalledWith('id-user', expect.anything(), expect.anything())
  })

  it('单文件失败被捕获，不影响其余', async () => {
    ;(saveContent as Mock).mockRejectedValueOnce(new Error('内容检测到疑似密钥'))
    const plan = {
      at: Date.now(),
      items: [
        { name: 'soul.md', localExists: true, changed: true, remoteContent: 'R1', localContent: 'L1', localFileId: 'id-soul' }
      ]
    }
    const results = await applyRestore(plan, new Set(['soul.md']))
    expect(results[0].ok).toBe(false)
    expect(results[0].error).toContain('密钥')
  })
})
