/**
 * 云端备份编排 —— 收集 4 个记忆文件并原子提交到 GitHub
 *
 * 幂等：推送前算内容哈希，与上次成功结果的 contentHash 相同则跳过（不产生空提交）。
 * 供选项页「立即备份」与后台 alarms 定时（S6）共用。
 */
import { listFiles, saveContent, createFile } from '../memory/memoryService'
import { getBackupConfig, saveBackupConfig, readAuthToken } from './backupConfig'
import { commitFiles, getFileContent, GithubApiError, type CommitFile } from './githubClient'
import { CLOUD_FILE_NAMES, type BackupResult, type RestorePlan, type RestoreItem } from './types'
import type { MemoryFileType } from '../types'

/** 待推送文件（名 + 内容） */
export interface CollectedFile {
  name: string
  content: string
}

/** 从记忆中心收集需上云的 4 个文件（缺失的跳过；返回按固定顺序） */
export async function collectCloudFiles(): Promise<CollectedFile[]> {
  const files = await listFiles()
  const byName = new Map(files.map((f) => [f.name.toLowerCase(), f]))
  const out: CollectedFile[] = []
  for (const name of CLOUD_FILE_NAMES) {
    const f = byName.get(name.toLowerCase())
    if (f) out.push({ name, content: f.content })
  }
  return out
}

/**
 * 计算幂等哈希（SHA-256 十六进制）。
 * 键含备份目标（target=owner/repo#branch:dir）+ 各文件名/长度/内容——改目标即失效，
 * 避免“换了仓库/目录但内容没变”被误判为无变化而静默跳过（伪装成功）。
 * @param target 目标标识串
 * @param files 待推送文件
 */
export async function hashContent(target: string, files: CollectedFile[]): Promise<string> {
  const joined =
    `${target} ` + files.map((f) => `${f.name} ${f.content.length} ${f.content}`).join('')
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(joined))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** 组装提交信息 */
function buildMessage(count: number): string {
  return `chore(memory-backup): sync ${count} files @ ${new Date().toISOString()}`
}

/** 记录结果到配置（成功/失败/跳过统一入口） */
async function persistResult(result: BackupResult): Promise<void> {
  await saveBackupConfig({
    github: {
      lastResult: result,
      ...(result.ok && !result.skipped ? { lastPushAt: result.at } : {})
    }
  })
}

/**
 * 执行一次云端推送。
 * @param opts.force 忽略幂等，强制推送（默认 false）
 * @returns 本次结果（同时已落配置）
 */
export async function runPush(opts: { force?: boolean } = {}): Promise<BackupResult> {
  const now = Date.now()
  const cfg = await getBackupConfig()
  const gh = cfg.github

  // 前置校验
  if (!gh.auth) {
    const r: BackupResult = { ok: false, fileCount: 0, error: '尚未连接 GitHub', at: now }
    await persistResult(r)
    return r
  }
  if (!gh.owner.trim() || !gh.repo.trim()) {
    const r: BackupResult = { ok: false, fileCount: 0, error: '请先填写仓库 owner 与仓库名', at: now }
    await persistResult(r)
    return r
  }

  const files = await collectCloudFiles()
  if (files.length === 0) {
    const r: BackupResult = { ok: false, fileCount: 0, error: '没有可备份的记忆文件', at: now }
    await persistResult(r)
    return r
  }

  // 目标标识（并入幂等键：改仓库/分支/目录即让上次哈希失效）
  const owner = gh.owner.trim()
  const repo = gh.repo.trim()
  const branch = gh.branch.trim() || 'main'
  const dir = gh.dir.trim().replace(/^\/+|\/+$/g, '')
  const target = `${owner}/${repo}#${branch}:${dir}`

  // 幂等：目标 + 内容与上次成功推送相同则跳过
  const hash = await hashContent(target, files)
  if (!opts.force && gh.lastResult?.ok && gh.lastResult.contentHash === hash) {
    const r: BackupResult = {
      ok: true,
      fileCount: files.length,
      at: now,
      contentHash: hash,
      skipped: true,
      commitSha: gh.lastResult.commitSha
    }
    await persistResult(r)
    return r
  }

  const token = readAuthToken(gh.auth)
  const commitInput: CommitFile[] = files.map((f) => ({
    path: dir ? `${dir}/${f.name}` : f.name,
    content: f.content
  }))

  try {
    const commitSha = await commitFiles(
      token,
      owner,
      repo,
      branch,
      buildMessage(files.length),
      commitInput
    )
    const r: BackupResult = { ok: true, fileCount: files.length, commitSha, at: Date.now(), contentHash: hash }
    await persistResult(r)
    return r
  } catch (e) {
    const msg = e instanceof GithubApiError ? e.message : (e as Error)?.message ?? '推送失败'
    const r: BackupResult = { ok: false, fileCount: files.length, error: msg, at: Date.now() }
    await persistResult(r)
    return r
  }
}

// ============ 恢复（从 GitHub 拉回覆盖） ============

/** 云端文件名 → 记忆文件类型（新建缺失文件时用） */
const NAME_TO_TYPE: Record<string, MemoryFileType> = {
  'soul.md': 'soul',
  'user.md': 'user',
  'skill-memory.md': 'skill',
  'tool-memory.md': 'tool'
}

/** 恢复的前置校验错误（供 UI 区分“配置问题”与“逐文件失败”） */
export class RestorePrecheckError extends Error {}

/**
 * 从 GitHub 拉取 4 个文件，与本地记忆比对，生成恢复计划（不落任何改动）。
 * @throws RestorePrecheckError 未连接/缺仓库配置时
 */
export async function buildRestorePlan(): Promise<RestorePlan> {
  const cfg = await getBackupConfig()
  const gh = cfg.github
  if (!gh.auth) throw new RestorePrecheckError('尚未连接 GitHub')
  if (!gh.owner.trim() || !gh.repo.trim()) throw new RestorePrecheckError('请先填写仓库 owner 与仓库名')

  const token = readAuthToken(gh.auth)
  const owner = gh.owner.trim()
  const repo = gh.repo.trim()
  const branch = gh.branch.trim() || 'main'
  const dir = gh.dir.trim().replace(/^\/+|\/+$/g, '')

  const localFiles = await listFiles()
  const localByName = new Map(localFiles.map((f) => [f.name.toLowerCase(), f]))

  const items: RestoreItem[] = []
  for (const name of CLOUD_FILE_NAMES) {
    const path = dir ? `${dir}/${name}` : name
    const remoteContent = await getFileContent(token, owner, repo, branch, path)
    if (remoteContent === null) continue // 远端无此文件：跳过（不纳入恢复）
    const local = localByName.get(name.toLowerCase())
    const localContent = local?.content ?? ''
    items.push({
      name,
      localExists: !!local,
      changed: !local || local.content !== remoteContent,
      remoteContent,
      localContent,
      localFileId: local?.id
    })
  }
  return { items, at: Date.now() }
}

/** 单文件恢复结果 */
export interface RestoreApplyResult {
  name: string
  ok: boolean
  error?: string
}

/**
 * 应用恢复：对选中的文件用远端内容覆盖本地（走 saveContent 建新版本 / createFile 新建）。
 * 逐文件独立处理，单个失败不影响其余；返回每个文件的结果。
 * @param plan 恢复计划
 * @param selectedNames 用户勾选要覆盖的文件名集合
 */
export async function applyRestore(
  plan: RestorePlan,
  selectedNames: Set<string>
): Promise<RestoreApplyResult[]> {
  const results: RestoreApplyResult[] = []
  for (const item of plan.items) {
    if (!selectedNames.has(item.name)) continue
    try {
      if (item.localExists && item.localFileId) {
        await saveContent(item.localFileId, item.remoteContent, '从 GitHub 恢复')
      } else {
        await createFile({
          name: item.name,
          content: item.remoteContent,
          type: NAME_TO_TYPE[item.name.toLowerCase()] ?? 'custom'
        })
      }
      results.push({ name: item.name, ok: true })
    } catch (e) {
      results.push({ name: item.name, ok: false, error: (e as Error)?.message ?? '恢复失败' })
    }
  }
  return results
}
