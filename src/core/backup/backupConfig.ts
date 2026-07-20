/**
 * 记忆备份配置 —— 读写 chrome.storage.local 的 ag_backup_config 键
 *
 * 提供默认值合并、局部更新（经内部串行化避免并发覆盖），以及令牌掩码工具。
 * 令牌存储前做轻量混淆（base64，非强加密，见文档 §8），读取时按需还原。
 */
import type { BackupConfig, GithubAuth } from './types'

/** 存储键 */
const KEY = 'ag_backup_config'

/** 默认配置 */
export function defaultBackupConfig(): BackupConfig {
  return {
    github: {
      enabled: false,
      auth: null,
      owner: '',
      repo: '',
      branch: 'main',
      dir: 'ag-memory-backup',
      intervalValue: 1,
      intervalUnit: 'day',
      lastPushAt: null,
      lastResult: null
    },
    local: {
      fsEnabled: false,
      fsAutoOnOpen: false,
      fsDirLabel: '',
      dlEnabled: false,
      dlIntervalValue: 1,
      dlIntervalUnit: 'day',
      dlSubdir: 'ag-memory-backup',
      lastLocalAt: null
    }
  }
}

/** 深合并默认值，容错缺失字段（storage 里可能是旧结构） */
function mergeDefaults(stored: Partial<BackupConfig> | undefined): BackupConfig {
  const def = defaultBackupConfig()
  if (!stored) return def
  return {
    github: { ...def.github, ...stored.github },
    local: { ...def.local, ...stored.local }
  }
}

/** 读取备份配置（合并默认值） */
export async function getBackupConfig(): Promise<BackupConfig> {
  try {
    const result = await chrome.storage.local.get(KEY)
    return mergeDefaults(result[KEY] as Partial<BackupConfig> | undefined)
  } catch (e) {
    throw new Error(`读取备份配置失败：${(e as Error)?.message ?? '未知错误'}`)
  }
}

/** 写操作串行队列，避免并发局部更新互相覆盖 */
let writeChain: Promise<void> = Promise.resolve()

/**
 * 剥离 Vue 响应式 Proxy，转为可结构化克隆的纯对象。
 * 与 core/store/settings.ts 的 toPlain 同因：reactive 对象直接交给
 * chrome.storage.local.set 序列化可能抛 "An object could not be cloned"。
 * BackupConfig 是纯数据（无函数/Date/循环引用），JSON 往返安全。
 */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 局部更新备份配置（github / local 各自浅合并；经串行队列保证写入顺序）
 * @param patch 局部字段（可只给 github 或 local 的部分字段）
 */
export async function saveBackupConfig(patch: {
  github?: Partial<BackupConfig['github']>
  local?: Partial<BackupConfig['local']>
}): Promise<void> {
  const current = await getBackupConfig()
  const next: BackupConfig = toPlain({
    github: { ...current.github, ...patch.github },
    local: { ...current.local, ...patch.local }
  })
  const task = writeChain.then(() => chrome.storage.local.set({ [KEY]: next }))
  writeChain = task.catch(() => undefined)
  return task.catch((e) => {
    throw new Error(`写入备份配置失败：${(e as Error)?.message ?? '未知错误'}`)
  })
}

// ============ 令牌混淆（非强加密，仅防肩窥/日志泄漏） ============

/** 混淆前缀，标记已编码的令牌 */
const OBFUSCATE_PREFIX = 'b64:'

/** 混淆令牌以便存储（Unicode 安全的 base64） */
export function obfuscateToken(raw: string): string {
  if (!raw) return raw
  try {
    const bytes = new TextEncoder().encode(raw)
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return OBFUSCATE_PREFIX + btoa(bin)
  } catch {
    return raw
  }
}

/** 还原被混淆的令牌 */
export function deobfuscateToken(stored: string): string {
  if (!stored?.startsWith(OBFUSCATE_PREFIX)) return stored
  try {
    const bin = atob(stored.slice(OBFUSCATE_PREFIX.length))
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    return ''
  }
}

/**
 * 令牌掩码（UI 展示用）：保留首尾少量字符，中间打码。
 * @param token 原始令牌
 */
export function maskToken(token: string): string {
  if (!token) return ''
  if (token.length <= 8) return '****'
  return `${token.slice(0, 4)}****${token.slice(-4)}`
}

/** 取鉴权令牌的明文（自动还原混淆），无凭据返回空串 */
export function readAuthToken(auth: GithubAuth | null): string {
  if (!auth) return ''
  return deobfuscateToken(auth.token)
}
