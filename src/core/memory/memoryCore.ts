/**
 * 记忆中心服务 —— 核心层
 *
 * 收敛「文件级记忆」的存储访问基础设施：安全校验、种子注入、读取、审计/版本工具，
 * 以及文件生命周期（创建/更新/保存内容/启停/删除/版本恢复/权限）。
 * 关联、待确认、命中率见 memoryRelations.ts；模型建议见 memorySuggestions.ts。
 * 对外统一出口是 memoryService.ts（barrel 再导出），组件不直接引本文件。
 *
 * 与旧的扁平偏好记忆（core/memory/longterm.ts，键 ag_memory）并行，互不干扰。
 */
import type {
  MemoryFile,
  MemoryFileType,
  MemoryVersion,
  MemoryChangeLog,
  MemoryChangeType,
  MemoryPermission
} from '../types'
import { getMemoryFiles, saveMemoryFiles } from '../store/settings'
import {
  putMemoryVersion,
  listMemoryVersions,
  deleteMemoryVersions,
  putMemoryChangeLog,
  listMemoryChangeLogs,
  deleteMemoryChangeLogs,
  deleteMemoryHitLogs,
  listPendingMemories,
  deletePendingMemory,
  putPendingMemory
} from '../store/db'
import { newId } from '../util/id'

/** 是否已注入演示种子的标记键（用户删空后不再重复注入） */
const SEEDED_KEY = 'ag_memory_seeded'

/**
 * 已执行"放开 soul/user 模型写入"迁移的标记键。
 * 模型写入门禁是后加的能力：老数据里 soul.md/user.md 的 allowModelWrite:false 只是旧默认值
 * ——此前虽有 UI 开关，但无任何代码消费它做实际写入门禁，故该 false 不代表用户的有效选择。
 * 据此做一次性对齐，避免老用户被迫手动逐个开权限。
 */
const MEM_WRITE_MIGRATED_KEY = 'ag_memory_write_migrated_v1'

/** 单个记忆文件内容大小上限（字符）；超出拒绝保存，防止无限膨胀 */
const MAX_CONTENT_CHARS = 50_000

/** 校验错误（供上层区分展示） */
export class MemoryValidationError extends Error {}

// ============ 安全：密钥检测 ============

/** 疑似密钥/Token 特征（命中则阻止保存，避免把凭据写进记忆） */
const SECRET_PATTERNS = [
  /(sk-[A-Za-z0-9]{16,})/,
  /(ghp_|gho_|xox[baprs]-)[A-Za-z0-9]{10,}/,
  /(AKIA[0-9A-Z]{16})/,
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----)/,
  /((?:api[_-]?key|secret|password|passwd|pwd|token)\s*[=:]\s*["']?[A-Za-z0-9/_+.-]{12,})/i
]

/**
 * 扫描文本中的疑似密钥，返回命中的特征描述（空数组表示未命中）
 *
 * 说明：这是基于前缀/关键词的启发式检测（best-effort），能拦截常见厂商密钥与
 * "key=value" 模式，但对不带前缀的高熵串（裸 JWT、纯 base64）存在盲区，不作强安全保证。
 * @param text 待扫描文本
 */
export function scanSecrets(text: string): string[] {
  if (!text) return []
  return SECRET_PATTERNS.filter((re) => re.test(text)).map((re) => re.source)
}

// ============ 种子注入 ============

/** 读取 seeded 标记 */
async function isSeeded(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get(SEEDED_KEY)
    return r[SEEDED_KEY] === true
  } catch {
    return false
  }
}

/** 首次注入演示种子（仅当从未注入且当前无文件时） */
async function ensureSeeded(files: MemoryFile[]): Promise<MemoryFile[]> {
  if (files.length > 0 || (await isSeeded())) return files
  const now = Date.now()
  const { buildSeedMemoryFiles, buildSeedVersions, buildSeedPendingMemories } = await import(
    './memorySeed'
  )
  const seeds = buildSeedMemoryFiles(now)
  await saveMemoryFiles(seeds)
  await chrome.storage.local.set({ [SEEDED_KEY]: true })
  // 版本与待确认记忆写入 IndexedDB（失败不影响文件可用）
  const versions = buildSeedVersions(seeds)
  const pendings = buildSeedPendingMemories(now)
  await Promise.all([
    ...versions.map((v) => putMemoryVersion(v)),
    ...pendings.map((p) => putPendingMemory(p))
  ]).catch((e) => console.warn('[AG] 写入记忆种子版本/待确认失败（不影响文件可用）', e))
  return seeds
}

/**
 * 一次性迁移：把老数据里 soul.md / user.md 的模型写入开关放开（对齐新种子）。
 * 仅在未迁移过时执行一次；只改这两个自维护文件，且只把 allowModelWrite 从 false 提升为
 * true、去掉 requireConfirmation（与新种子"直写"策略一致），不动其他文件与其他权限位。
 *
 * 该"允许模型写入"开关此前虽有 UI 复选框，但无任何代码消费它做写入门禁（本轮 update_memory
 * 才首次用到），故老数据里的 false 只是无实际效果的旧默认值，放开不会推翻用户的有效选择。
 *
 * 热路径优化：先看内存里的 files——只有当确实存在"soul/user 且未开写入"的候选时才去读
 * 迁移标记；迁移完成（或新装种子本就为 true）后该候选恒不存在，后续 listFiles 零存储 I/O，
 * 与 ensureSeeded 的 `files.length>0` 短路同构。
 * @param files 当前文件列表
 * @returns 迁移后的文件列表（无需迁移时原样返回）
 */
async function ensureWriteMigrated(files: MemoryFile[]): Promise<MemoryFile[]> {
  const hasCandidate = files.some(
    (f) => (f.type === 'soul' || f.type === 'user') && !f.permissions.allowModelWrite
  )
  if (!hasCandidate) return files // 无可迁移候选（含迁移已完成的常态）：零存储读取直接返回

  let migrated = false
  try {
    const r = await chrome.storage.local.get(MEM_WRITE_MIGRATED_KEY)
    migrated = r[MEM_WRITE_MIGRATED_KEY] === true
  } catch {
    return files // 无 storage（异常环境）时不迁移，避免误判
  }
  // 已迁移：候选是用户在迁移后主动关闭的，尊重其选择，不再提升
  if (migrated) return files

  const next = files.map((f) => {
    if ((f.type === 'soul' || f.type === 'user') && !f.permissions.allowModelWrite) {
      return {
        ...f,
        permissions: { ...f.permissions, allowModelWrite: true, requireConfirmation: false }
      }
    }
    return f
  })
  await saveMemoryFiles(next)
  await chrome.storage.local.set({ [MEM_WRITE_MIGRATED_KEY]: true }).catch(() => undefined)
  return next
}

// ============ 读取 ============

/** 列出全部记忆文件（首次调用会注入演示种子，并对齐 soul/user 的模型写入开关） */
export async function listFiles(): Promise<MemoryFile[]> {
  return ensureWriteMigrated(await ensureSeeded(await getMemoryFiles()))
}

/** 注入对话的记忆文件总字数预算（超出按类型优先级截断） */
const INJECT_FILE_CHAR_BUDGET = 6000

/** 文件类型注入优先级（越小越先注入；身份/用户画像最高） */
const TYPE_INJECT_ORDER: Record<MemoryFileType, number> = {
  soul: 0,
  user: 1,
  project: 2,
  skill: 3,
  tool: 4,
  custom: 5
}

/**
 * 组装注入 system prompt 的「记忆中心文件」上下文。
 *
 * 与扁平偏好记忆（longterm.ts）并行的第二条注入通道：把用户在记忆中心启用的文件
 * （soul.md / user.md 等画像与事实）整体带入对话。受字数预算约束，超出按类型优先级
 * （soul>user>project>skill>tool>custom）保留高优先级文件。
 *
 * 权限：仅注入 `enabled && permissions.allowModelRead`；当目标模型为云端时，额外要求
 * `permissions.allowCloudModel`（敏感数据禁止上云的开关）。
 *
 * @param opts.cloudModel 目标模型是否为云端（决定是否应用 allowCloudModel 闸门）
 * @returns 注入文本；无可注入文件时返回 null
 */
export async function buildMemoryFileContext(opts: { cloudModel: boolean }): Promise<string | null> {
  const files = await listFiles()
  const eligible = files
    .filter((f) => f.enabled && f.permissions.allowModelRead)
    .filter((f) => (opts.cloudModel ? f.permissions.allowCloudModel : true))
    .filter((f) => f.content.trim().length > 0)
    .sort(
      (a, b) =>
        TYPE_INJECT_ORDER[a.type] - TYPE_INJECT_ORDER[b.type] || b.updatedAt - a.updatedAt
    )
  if (eligible.length === 0) return null

  const TRUNC_MARK = '\n…（内容过长已截断）'
  // 单文件截断上限（预算的一半）：避免最高优先级文件（soul 恒排第一）内容过长时独占
  // 全部预算，把 user.md 等后续文件挤成零注入。若已是最后一个合格文件则不设此限。
  const PER_FILE_MAX = Math.floor(INJECT_FILE_CHAR_BUDGET / 2)

  const blocks: string[] = []
  let used = 0
  for (let i = 0; i < eligible.length; i++) {
    const remaining = INJECT_FILE_CHAR_BUDGET - used
    if (remaining <= 0) break
    const f = eligible[i]
    const header = `### ${f.name}\n`
    const body = f.content.trim()
    const full = `${header}${body}`
    if (full.length <= remaining) {
      blocks.push(full)
      used += full.length
      continue
    }
    // 需截断：为后续文件保留余量，单文件最多占 remaining 与 PER_FILE_MAX 的较小值；
    // 已是最后一个合格文件时可用满剩余预算。
    const isLast = i === eligible.length - 1
    const cap = isLast ? remaining : Math.min(remaining, PER_FILE_MAX)
    const room = cap - header.length - TRUNC_MARK.length
    if (room <= 0) continue // 该文件连头部都放不下，跳过，把机会留给更小的后续文件
    blocks.push(`${header}${body.slice(0, room)}${TRUNC_MARK}`)
    used += cap
  }
  if (blocks.length === 0) return null

  return ['以下是关于该用户与项目的长期记忆文件（画像/事实/规则），回答时须参考并保持一致：', ...blocks].join(
    '\n\n'
  )
}

/** 按 id 获取一个记忆文件 */
export async function getFile(id: string): Promise<MemoryFile | undefined> {
  return (await listFiles()).find((f) => f.id === id)
}

/** 读取某文件的历史版本（倒序） */
export function getVersions(fileId: string): Promise<MemoryVersion[]> {
  return listMemoryVersions(fileId)
}

/** 读取某个具体版本 */
export async function getVersion(fileId: string, versionId: string): Promise<MemoryVersion | undefined> {
  return (await listMemoryVersions(fileId)).find((v) => v.id === versionId)
}

/** 读取某文件的修改记录（倒序） */
export function getChangeLogs(fileId: string): Promise<MemoryChangeLog[]> {
  return listMemoryChangeLogs(fileId)
}

// ============ 审计与版本工具（供本模块与兄弟模块复用） ============

/**
 * 追加一条修改记录（审计）；失败静默（不阻断主写操作）
 * @param fileId 文件 ID
 * @param type 变更类型
 * @param summary 摘要
 * @param extra 可选的版本/来源/diff 字段
 */
export async function appendChangeLog(
  fileId: string,
  type: MemoryChangeType,
  summary: string,
  extra: Partial<Pick<MemoryChangeLog, 'version' | 'source' | 'operator' | 'diffFrom' | 'diffTo'>> = {}
): Promise<void> {
  const log: MemoryChangeLog = {
    id: newId(),
    fileId,
    type,
    summary,
    source: extra.source ?? '人工',
    operator: extra.operator ?? 'admin',
    createdAt: Date.now(),
    version: extra.version,
    diffFrom: extra.diffFrom,
    diffTo: extra.diffTo
  }
  await putMemoryChangeLog(log).catch((e) => console.warn('[AG] 写入记忆修改记录失败', e))
}

/**
 * 递增语义版本号的补丁位（v1.2.3 → v1.2.4；无法解析时回退追加 .1）
 * @param version 当前版本号
 */
export function bumpVersion(version: string): string {
  const m = version.match(/^v?(\d+)\.(\d+)\.(\d+)$/)
  if (!m) return `${version}.1`
  const [, major, minor, patch] = m
  return `v${major}.${minor}.${Number(patch) + 1}`
}

/** 校验文件内容：大小上限 + 密钥检测（命中即抛，阻止保存） */
export function assertContentSafe(content: string): void {
  if (content.length > MAX_CONTENT_CHARS) {
    throw new MemoryValidationError(
      `内容过长（${content.length} 字符，上限 ${MAX_CONTENT_CHARS}），请精简后再保存。`
    )
  }
  if (scanSecrets(content).length) {
    throw new MemoryValidationError('内容中检测到疑似密钥/凭据，出于安全已阻止保存。请移除后重试。')
  }
}

/** 断言文件名合法：非空、.md 结尾、无路径穿越、无非法字符；返回规范化名 */
function assertFileName(name: string, files: MemoryFile[], excludeId?: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new MemoryValidationError('文件名不能为空')
  if (/[\\/]|\.\./.test(trimmed)) throw new MemoryValidationError('文件名不能包含路径分隔符或 ..')
  if (!/^[\w.-]+\.md$/i.test(trimmed)) {
    throw new MemoryValidationError('文件名需以 .md 结尾，且仅含字母、数字、下划线、点、连字符')
  }
  if (files.some((f) => f.id !== excludeId && f.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new MemoryValidationError(`文件名「${trimmed}」已存在`)
  }
  return trimmed
}

/** 默认权限（新建文件用） */
export function defaultPermission(): MemoryPermission {
  return {
    readableRoleIds: ['planner', 'navigator', 'validator'],
    editableRoleIds: ['planner'],
    agentIds: ['planner', 'navigator', 'validator'],
    projectIds: ['current'],
    skillIds: [],
    allowModelRead: true,
    allowModelWrite: false,
    requireConfirmation: true,
    allowExport: true,
    allowCloudModel: true,
    recordHitLogs: true
  }
}

/**
 * 通知运行时记忆配置已变化（best-effort；SW 侧监听做预留处理，见 service-worker.ts）
 * @param fileId 变更文件 ID
 * @param action 动作
 */
export function notifyUpdated(fileId: string, action: MemoryChangeType): void {
  try {
    chrome.runtime?.sendMessage?.({ type: 'MEMORY_CONFIG_UPDATED', payload: { fileId, action } }).catch(
      () => undefined
    )
  } catch {
    // 无 runtime（如测试环境）时静默
  }
}

// ============ 写入：创建 / 更新 / 内容 / 启停 / 删除 / 恢复 / 权限 ============

/**
 * 写入一个新版本并把它设为当前版本（saveContent/restoreVersion/acceptSuggestion 共用）。
 * 已假定内容已过 assertContentSafe 校验。返回更新后的文件。
 * @param id 文件 ID
 * @param content 新内容
 * @param source 版本来源
 * @param changeSummary 变更说明
 * @param operator 操作者（审计/版本创建人）
 */
export async function writeNewVersion(
  id: string,
  content: string,
  source: MemoryVersion['source'],
  changeSummary: string,
  operator: string
): Promise<MemoryFile> {
  const files = await listFiles()
  const idx = files.findIndex((f) => f.id === id)
  if (idx === -1) throw new MemoryValidationError('记忆文件不存在')
  const current = files[idx]
  const prevVersion = current.currentVersion
  const nextVersion = bumpVersion(prevVersion)
  const now = Date.now()
  const merged: MemoryFile = { ...current, content, currentVersion: nextVersion, updatedAt: now, updatedBy: operator }
  const next = files.slice()
  next[idx] = merged
  await saveMemoryFiles(next)
  await putMemoryVersion({
    id: newId(),
    fileId: id,
    version: nextVersion,
    content,
    changeSummary,
    source,
    createdAt: now,
    createdBy: operator
  }).catch((e) => console.warn('[AG] 写入版本失败', e))
  const changeType = source === 'restore' ? 'restore' : 'edit'
  await appendChangeLog(id, changeType, changeSummary, {
    version: nextVersion,
    source: operator === 'admin' ? '人工' : operator,
    diffFrom: prevVersion,
    diffTo: nextVersion
  })
  // 运行时通知 action 与审计 type 保持一致（恢复语义不被抹成 edit）
  notifyUpdated(id, changeType)
  return merged
}

/**
 * 新建一个记忆文件（同时写入初始版本 + 审计）
 * @param patch 表单字段（至少含 name）
 */
export async function createFile(patch: Partial<MemoryFile>): Promise<MemoryFile> {
  const files = await listFiles()
  const name = assertFileName(patch.name ?? '', files)
  const content = patch.content ?? ''
  assertContentSafe(content)
  const now = Date.now()
  const version = patch.currentVersion ?? 'v1.0.0'
  const file: MemoryFile = {
    id: newId(),
    name,
    description: patch.description ?? '',
    type: patch.type ?? 'custom',
    content,
    enabled: patch.enabled ?? true,
    currentVersion: version,
    riskLevel: patch.riskLevel ?? 'L0',
    sensitivity: patch.sensitivity ?? 'internal',
    permissions: patch.permissions ?? defaultPermission(),
    relatedMemoryIds: patch.relatedMemoryIds ?? [],
    retentionDays: patch.retentionDays,
    hitCount: 0,
    retrievalCount: 0,
    builtin: false,
    createdAt: now,
    createdBy: 'admin',
    updatedAt: now,
    updatedBy: 'admin'
  }
  await saveMemoryFiles([...files, file])
  await putMemoryVersion({
    id: newId(),
    fileId: file.id,
    version,
    content,
    changeSummary: '创建文件',
    source: 'manual',
    createdAt: now,
    createdBy: 'admin'
  }).catch((e) => console.warn('[AG] 写入初始版本失败', e))
  await appendChangeLog(file.id, 'create', `创建记忆文件「${name}」`, { version })
  notifyUpdated(file.id, 'create')
  return file
}

/**
 * 更新一个记忆文件的元数据（内容/版本变更不走这里，类型层已排除并兜底剥离）
 * @param id 文件 ID
 * @param patch 局部字段（不含 content/currentVersion）
 */
export async function updateFile(
  id: string,
  patch: Omit<Partial<MemoryFile>, 'content' | 'currentVersion'>
): Promise<MemoryFile> {
  const files = await listFiles()
  const idx = files.findIndex((f) => f.id === id)
  if (idx === -1) throw new MemoryValidationError('记忆文件不存在')
  const current = files[idx]
  const name = patch.name !== undefined ? assertFileName(patch.name, files, id) : current.name
  // 兜底剥离 content/currentVersion，防止安全校验与版本机制被绕过（类型已排除，双保险）
  const { content: _c, currentVersion: _v, ...safePatch } = patch as Partial<MemoryFile>
  void _c
  void _v
  const merged: MemoryFile = { ...current, ...safePatch, id, name, updatedAt: Date.now(), updatedBy: 'admin' }
  const next = files.slice()
  next[idx] = merged
  await saveMemoryFiles(next)
  await appendChangeLog(id, 'edit', `更新文件「${name}」信息`, { version: merged.currentVersion })
  notifyUpdated(id, 'edit')
  return merged
}

/**
 * 保存文件内容（创建新版本 + 更新当前内容 + 审计）
 * @param id 文件 ID
 * @param content 新内容
 * @param changeSummary 变更说明
 */
export async function saveContent(id: string, content: string, changeSummary = ''): Promise<MemoryFile> {
  assertContentSafe(content)
  return writeNewVersion(id, content, 'manual', changeSummary || '编辑内容', 'admin')
}

/**
 * 启用/停用一个文件（soul.md 等内置文件不可停用）
 * @param id 文件 ID
 * @param enabled 目标状态
 */
export async function setEnabled(id: string, enabled: boolean): Promise<MemoryFile> {
  const files = await listFiles()
  const idx = files.findIndex((f) => f.id === id)
  if (idx === -1) throw new MemoryValidationError('记忆文件不存在')
  const current = files[idx]
  if (current.builtin && !enabled) throw new MemoryValidationError('内置记忆文件不可停用')
  const merged = { ...current, enabled, updatedAt: Date.now(), updatedBy: 'admin' }
  const next = files.slice()
  next[idx] = merged
  await saveMemoryFiles(next)
  await appendChangeLog(id, 'toggle', enabled ? '启用文件' : '停用文件', { version: current.currentVersion })
  notifyUpdated(id, 'toggle')
  return merged
}

/**
 * 删除一个记忆文件（内置不可删；清理版本/记录/命中日志、反向关联、孤儿待确认）
 * @param id 文件 ID
 */
export async function deleteFile(id: string): Promise<void> {
  const files = await listFiles()
  const file = files.find((f) => f.id === id)
  if (!file) throw new MemoryValidationError('记忆文件不存在')
  if (file.builtin) throw new MemoryValidationError('内置记忆文件不可删除')
  // 移除该文件本身，并从其余文件的 relatedMemoryIds 中剔除对它的反向引用，
  // 维持关联双向一致性，避免悬挂引用（getRelations 直接读 relatedMemoryIds）。
  const remaining = files
    .filter((f) => f.id !== id)
    .map((f) =>
      f.relatedMemoryIds.includes(id)
        ? { ...f, relatedMemoryIds: f.relatedMemoryIds.filter((x) => x !== id) }
        : f
    )
  await saveMemoryFiles(remaining)
  // 清理指向该文件的待确认记忆（否则确认时会写入不存在的目标而静默无效）
  const orphanPendings = (await listPendingMemories()).filter((p) => p.targetFileId === id)
  await Promise.all([
    deleteMemoryVersions(id),
    deleteMemoryChangeLogs(id),
    deleteMemoryHitLogs(id),
    ...orphanPendings.map((p) => deletePendingMemory(p.id))
  ]).catch((e) => console.warn('[AG] 清理记忆文件关联数据失败', e))
  notifyUpdated(id, 'delete')
}

/**
 * 恢复到某个历史版本（把该版本内容作为新版本写入，保留历史）
 * @param fileId 文件 ID
 * @param versionId 目标版本 ID
 */
export async function restoreVersion(fileId: string, versionId: string): Promise<MemoryFile> {
  const version = await getVersion(fileId, versionId)
  if (!version) throw new MemoryValidationError('目标版本不存在')
  return writeNewVersion(fileId, version.content, 'restore', `恢复到版本 ${version.version}`, 'admin')
}

/**
 * 更新文件权限配置（+ 审计）
 * @param id 文件 ID
 * @param permissions 新权限
 */
export async function updatePermissions(id: string, permissions: MemoryPermission): Promise<MemoryFile> {
  const updated = await updateFile(id, { permissions })
  await appendChangeLog(id, 'permission', '更新权限设置', { version: updated.currentVersion })
  notifyUpdated(id, 'permission')
  return updated
}
