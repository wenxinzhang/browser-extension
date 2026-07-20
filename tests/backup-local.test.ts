/**
 * 本地磁盘备份编排单元测试（localBackup）
 *
 * mock memoryService.listFiles、fsHandleStore（句柄与权限）；backupConfig 走真实实现，
 * 以内存 Map 桩替换 chrome.storage.local；桩 chrome.downloads.download。覆盖：
 * - collectLocalContent：取 memory.md / 无则 null
 * - runDownloadBackup（通道 B）：download 参数（filename/saveAs/overwrite/data URL）+ 落 lastLocalAt + 错误
 * - writeToDirectory（通道 A）：无句柄/权限失效非交互报错、授权后写入并落 lastLocalAt
 */
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest'

const mem = new Map<string, unknown>()

vi.mock('../src/core/memory/memoryService', () => ({
  listFiles: vi.fn(() => Promise.resolve([]))
}))

vi.mock('../src/core/backup/fsHandleStore', () => ({
  loadDirHandle: vi.fn(() => Promise.resolve(null)),
  saveDirHandle: vi.fn(() => Promise.resolve()),
  clearDirHandle: vi.fn(() => Promise.resolve()),
  queryHandlePermission: vi.fn(() => Promise.resolve('granted')),
  requestHandlePermission: vi.fn(() => Promise.resolve(true))
}))

import { listFiles } from '../src/core/memory/memoryService'
import {
  loadDirHandle,
  queryHandlePermission,
  requestHandlePermission
} from '../src/core/backup/fsHandleStore'
import {
  collectLocalContent,
  runDownloadBackup,
  writeToDirectory,
  pickDirectory
} from '../src/core/backup/localBackup'
import { getBackupConfig } from '../src/core/backup/backupConfig'

/** 最近一次 downloads.download 调用参数 */
let lastDownload: Record<string, unknown> | null = null
/** download 是否模拟失败（设消息即失败） */
let downloadError: string | null = null

function file(name: string, content: string): unknown {
  return { id: name, name, content }
}

beforeEach(() => {
  vi.clearAllMocks()
  mem.clear()
  lastDownload = null
  downloadError = null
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
    downloads: {
      download: (opts: Record<string, unknown>, cb: (id?: number) => void) => {
        lastDownload = opts
        // 通过 getter 暴露 lastError，回调后清理
        Object.defineProperty(chrome.runtime, 'lastError', {
          configurable: true,
          get: () => (downloadError ? { message: downloadError } : undefined)
        })
        cb(downloadError ? undefined : 1)
      }
    },
    runtime: {}
  })
  ;(listFiles as Mock).mockResolvedValue([file('memory.md', '# 项目记忆\n内容')])
})

describe('collectLocalContent', () => {
  it('取 memory.md 内容', async () => {
    expect(await collectLocalContent()).toBe('# 项目记忆\n内容')
  })

  it('无 memory.md 返回 null', async () => {
    ;(listFiles as Mock).mockResolvedValue([file('soul.md', 'x')])
    expect(await collectLocalContent()).toBeNull()
  })
})

describe('runDownloadBackup（通道 B）', () => {
  it('用正确参数发起下载并落 lastLocalAt', async () => {
    mem.set('ag_backup_config', { local: { dlSubdir: 'my-backup' } })
    const ok = await runDownloadBackup()
    expect(ok).toBe(true)
    expect(lastDownload?.filename).toBe('my-backup/memory.md')
    expect(lastDownload?.saveAs).toBe(false)
    expect(lastDownload?.conflictAction).toBe('overwrite')
    expect(String(lastDownload?.url)).toMatch(/^data:text\/markdown;base64,/)
    const cfg = await getBackupConfig()
    expect(cfg.local.lastLocalAt).toBeTruthy()
  })

  it('子目录为空回退默认 ag-memory-backup', async () => {
    mem.set('ag_backup_config', { local: { dlSubdir: '  ' } })
    await runDownloadBackup()
    expect(lastDownload?.filename).toBe('ag-memory-backup/memory.md')
  })

  it('净化子目录：剔除 .. 与 . 段防路径穿越', async () => {
    mem.set('ag_backup_config', { local: { dlSubdir: 'a/../b/./c' } })
    await runDownloadBackup()
    expect(lastDownload?.filename).toBe('a/b/c/memory.md')
  })

  it('data URL 的 base64 可无损还原中文内容', async () => {
    ;(listFiles as Mock).mockResolvedValue([file('memory.md', '# 记忆\n中文 🌏 内容')])
    mem.set('ag_backup_config', { local: {} })
    await runDownloadBackup()
    const b64 = String(lastDownload?.url).split(',')[1]
    const bin = atob(b64)
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    expect(new TextDecoder().decode(bytes)).toBe('# 记忆\n中文 🌏 内容')
  })

  it('无 memory.md 抛错', async () => {
    ;(listFiles as Mock).mockResolvedValue([])
    await expect(runDownloadBackup()).rejects.toThrow(/没有可备份/)
  })

  it('下载失败抛错', async () => {
    downloadError = '磁盘已满'
    await expect(runDownloadBackup()).rejects.toThrow(/磁盘已满/)
  })
})

describe('writeToDirectory（通道 A）', () => {
  it('无句柄抛错', async () => {
    ;(loadDirHandle as Mock).mockResolvedValue(null)
    await expect(writeToDirectory()).rejects.toThrow(/尚未选择备份目录/)
  })

  it('权限失效且非交互：抛“重新授权”', async () => {
    ;(loadDirHandle as Mock).mockResolvedValue({ name: 'D:\\backup' })
    ;(queryHandlePermission as Mock).mockResolvedValue('prompt')
    await expect(writeToDirectory({ interactive: false })).rejects.toThrow(/重新授权/)
  })

  it('授权通过：写入内容并落 lastLocalAt', async () => {
    const written: string[] = []
    const writable = { write: (c: string) => written.push(c), close: () => Promise.resolve() }
    const fileHandle = { createWritable: () => Promise.resolve(writable) }
    const handle = {
      name: 'D:\\backup',
      getFileHandle: (n: string, o: unknown) => {
        void n
        void o
        return Promise.resolve(fileHandle)
      }
    }
    ;(loadDirHandle as Mock).mockResolvedValue(handle)
    ;(queryHandlePermission as Mock).mockResolvedValue('granted')

    const ok = await writeToDirectory()
    expect(ok).toBe(true)
    expect(written).toEqual(['# 项目记忆\n内容'])
    const cfg = await getBackupConfig()
    expect(cfg.local.lastLocalAt).toBeTruthy()
  })

  it('权限为 prompt 且交互式：申请提权通过后写入', async () => {
    const written: string[] = []
    const writable = { write: (c: string) => written.push(c), close: () => Promise.resolve() }
    const handle = {
      name: 'D:\\backup',
      getFileHandle: () => Promise.resolve({ createWritable: () => Promise.resolve(writable) })
    }
    ;(loadDirHandle as Mock).mockResolvedValue(handle)
    ;(queryHandlePermission as Mock).mockResolvedValue('prompt')
    ;(requestHandlePermission as Mock).mockResolvedValue(true)

    const ok = await writeToDirectory({ interactive: true })
    expect(ok).toBe(true)
    expect(requestHandlePermission).toHaveBeenCalled()
    expect(written).toEqual(['# 项目记忆\n内容'])
  })
})

describe('pickDirectory（通道 A）', () => {
  it('用户取消（AbortError）返回 null', async () => {
    vi.stubGlobal('showDirectoryPicker', () => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })))
    expect(await pickDirectory()).toBeNull()
  })

  it('选中目录：持久化并返回目录名', async () => {
    vi.stubGlobal('showDirectoryPicker', () => Promise.resolve({ name: 'D:\\my-backup' }))
    const label = await pickDirectory()
    expect(label).toBe('D:\\my-backup')
    const cfg = await getBackupConfig()
    expect(cfg.local.fsDirLabel).toBe('D:\\my-backup')
  })
})
