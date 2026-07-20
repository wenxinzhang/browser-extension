/**
 * 记忆备份与同步 —— 类型定义
 *
 * 双通道备份：
 * - 云端（GitHub）：soul.md / user.md / skill-memory.md / tool-memory.md → 私有仓库
 * - 本地（磁盘）：memory.md → 文件系统访问 API（任意目录）+ downloads（后台定时）
 *
 * 配置整体存 chrome.storage.local 的 ag_backup_config 键（见 backupConfig.ts）。
 * 令牌只存本类型内，绝不写入任何记忆文件。
 */

/** 云端固定备份的文件名（按业务规则硬编码，用户不逐一勾选） */
export const CLOUD_FILE_NAMES = [
  'soul.md',
  'user.md',
  'skill-memory.md',
  'tool-memory.md'
] as const

/** 本地固定备份的文件名 */
export const LOCAL_FILE_NAME = 'memory.md'

/** 间隔单位 */
export type IntervalUnit = 'hour' | 'day'

/**
 * GitHub 鉴权凭据（OAuth 设备流程 token 或 PAT，二选一）。
 * 令牌存储前做轻量混淆，UI 一律掩码显示（非强加密，见文档 §8）。
 */
export type GithubAuth =
  | {
      kind: 'oauth'
      /** 用户自建 OAuth App 的 client_id（公开值） */
      clientId: string
      /** access_token（混淆存储） */
      token: string
      /** 授权 scope */
      scope: string
      /** GitHub 登录名（GET /user 得到） */
      login: string
    }
  | {
      kind: 'pat'
      /** 个人访问令牌（混淆存储） */
      token: string
      login: string
    }

/** 一次备份/推送的结果（落配置，供 UI 展示上次状态） */
export interface BackupResult {
  ok: boolean
  /** 成功处理的文件数 */
  fileCount: number
  /** 成功时的 commit sha（云端） */
  commitSha?: string
  /** 失败原因（人类可读） */
  error?: string
  /** 完成时间戳 */
  at: number
  /** 本次备份内容的哈希（用于幂等：与上次相同则跳过推送） */
  contentHash?: string
  /** 内容与上次完全一致，已跳过推送（非失败） */
  skipped?: boolean
}

/** GitHub 云端备份配置 */
export interface GithubBackupConfig {
  enabled: boolean
  /** 鉴权凭据；null=未登录 */
  auth: GithubAuth | null
  /** 仓库 owner（个人或组织） */
  owner: string
  /** 仓库名（建议私有） */
  repo: string
  /** 目标分支 */
  branch: string
  /** 仓库内子目录 */
  dir: string
  /** 自定义间隔数值 */
  intervalValue: number
  /** 间隔单位 */
  intervalUnit: IntervalUnit
  /** 上次成功推送时间 */
  lastPushAt: number | null
  /** 上次结果 */
  lastResult: BackupResult | null
}

/** 本地磁盘备份配置（双通道） */
export interface LocalBackupConfig {
  // 通道 A：文件系统访问 API（任意目录，仅选项页可写）
  fsEnabled: boolean
  /** 打开记忆中心/选项页时自动写一次 */
  fsAutoOnOpen: boolean
  /** 已授权目录的展示名（句柄本体存 IndexedDB，不入此对象） */
  fsDirLabel: string
  // 通道 B：downloads（后台定时，只能写下载目录子文件夹）
  dlEnabled: boolean
  dlIntervalValue: number
  dlIntervalUnit: IntervalUnit
  /** 下载目录下的子文件夹 */
  dlSubdir: string
  /** 上次本地写入时间（任一通道） */
  lastLocalAt: number | null
}

/** 备份总配置（ag_backup_config） */
export interface BackupConfig {
  github: GithubBackupConfig
  local: LocalBackupConfig
}

/** 恢复计划中的单文件项 */
export interface RestoreItem {
  /** 文件名（如 soul.md） */
  name: string
  /** 本地是否已存在同名记忆文件 */
  localExists: boolean
  /** 远端与本地内容是否不同（本地不存在时恒为 true） */
  changed: boolean
  /** 远端内容 */
  remoteContent: string
  /** 本地内容（不存在时为空串） */
  localContent: string
  /** 对应的本地记忆文件 id（存在时） */
  localFileId?: string
}

/** 从 GitHub 拉取后生成的恢复计划 */
export interface RestorePlan {
  items: RestoreItem[]
  /** 生成时间 */
  at: number
}
