/**
 * 本地磁盘备份编排 —— memory.md 双通道
 *
 * 通道 A（文件系统访问 API）：可选任意目录，写盘只能在文档上下文（选项页）发生。
 * 通道 B（chrome.downloads）：可后台定时写，但只能落到下载目录的子文件夹。
 * 见文档 §6。SW 无文件系统访问 API，故后台定时由通道 B 承担。
 */
import { listFiles } from '../memory/memoryService'
import { getBackupConfig, saveBackupConfig } from './backupConfig'
import {
  saveDirHandle,
  loadDirHandle,
  queryHandlePermission,
  requestHandlePermission
} from './fsHandleStore'
import { LOCAL_FILE_NAME } from './types'

/** 收集本地要备份的 memory.md 内容（不存在返回 null） */
export async function collectLocalContent(): Promise<string | null> {
  const files = await listFiles()
  const f = files.find((x) => x.name.toLowerCase() === LOCAL_FILE_NAME.toLowerCase())
  return f ? f.content : null
}

// ============ 通道 A：文件系统访问 API（任意目录） ============

/** 文件系统访问 API 是否可用（仅文档上下文） */
export function isFsAccessSupported(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

/**
 * 让用户选择备份目录并持久化句柄（需用户手势）。
 * @returns 目录展示名；用户取消返回 null
 */
export async function pickDirectory(): Promise<string | null> {
  const picker = (globalThis as {
    showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>
  }).showDirectoryPicker
  if (!picker) throw new Error('当前环境不支持文件系统访问 API')
  let handle: FileSystemDirectoryHandle
  try {
    handle = await picker({ mode: 'readwrite' })
  } catch (e) {
    // 用户取消选择：DOMException AbortError，静默返回 null
    if ((e as Error)?.name === 'AbortError') return null
    throw e
  }
  await saveDirHandle(handle)
  await saveBackupConfig({ local: { fsDirLabel: handle.name } })
  return handle.name
}

/**
 * 把 memory.md 写入已授权目录（通道 A）。仅文档上下文可调用。
 * @param opts.interactive 允许在权限未授予时弹窗申请（需用户手势）；后台/自动写传 false
 * @returns 是否写入成功
 */
export async function writeToDirectory(opts: { interactive?: boolean } = {}): Promise<boolean> {
  const handle = await loadDirHandle()
  if (!handle) throw new Error('尚未选择备份目录')

  const state = await queryHandlePermission(handle, 'readwrite')
  if (state !== 'granted') {
    if (!opts.interactive) throw new Error('目录授权已失效，请在选项页重新授权')
    const ok = await requestHandlePermission(handle, 'readwrite')
    if (!ok) throw new Error('未获得目录写入授权')
  }

  const content = await collectLocalContent()
  if (content === null) throw new Error('没有可备份的 memory.md')

  const fileHandle = await handle.getFileHandle(LOCAL_FILE_NAME, { create: true })
  const writable = await fileHandle.createWritable()
  try {
    await writable.write(content)
  } finally {
    await writable.close()
  }
  await saveBackupConfig({ local: { lastLocalAt: Date.now() } })
  return true
}

// ============ 通道 B：chrome.downloads（后台定时可用） ============

/** 把文本编码为 data URL（SW 无 Blob URL，用 base64 data URL 作下载源） */
function toDataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `data:text/markdown;base64,${btoa(bin)}`
}

/**
 * 通过 chrome.downloads 把 memory.md 写到下载目录子文件夹（通道 B，后台定时可用）。
 * @returns 是否成功发起并完成下载
 */
export async function runDownloadBackup(): Promise<boolean> {
  const cfg = await getBackupConfig()
  // 净化子目录：拆分后剔除空段、. 与 ..（防路径穿越；浏览器本就拒绝，此为防御性冗余）
  const subdir =
    cfg.local.dlSubdir
      .trim()
      .split('/')
      .filter((s) => s && s !== '.' && s !== '..')
      .join('/') || 'ag-memory-backup'
  const content = await collectLocalContent()
  if (content === null) throw new Error('没有可备份的 memory.md')

  const url = toDataUrl(content)
  const filename = `${subdir}/${LOCAL_FILE_NAME}`
  await new Promise<void>((resolve, reject) => {
    chrome.downloads.download(
      { url, filename, saveAs: false, conflictAction: 'overwrite' },
      (downloadId) => {
        const err = chrome.runtime.lastError
        if (err || downloadId === undefined) {
          reject(new Error(err?.message ?? '下载失败'))
        } else {
          resolve()
        }
      }
    )
  })
  await saveBackupConfig({ local: { lastLocalAt: Date.now() } })
  return true
}
