/**
 * 记忆中心服务 —— 关联 / 待确认 / 命中率
 *
 * 依赖 memoryCore 的读写原语与审计工具。对外经 memoryService.ts 再导出。
 */
import type { MemoryRelation, PendingMemory } from '../types'
import {
  listMemoryHitLogs,
  listAllMemoryHitLogs,
  listPendingMemories,
  putPendingMemory,
  deletePendingMemory
} from '../store/db'
import { saveMemoryFiles } from '../store/settings'
import {
  MemoryValidationError,
  listFiles,
  getFile,
  saveContent,
  appendChangeLog,
  notifyUpdated
} from './memoryCore'

// ============ 关联记忆 ============

/** 读取某文件的关联关系（以 relatedMemoryIds 为准，派生为 MemoryRelation 视图） */
export async function getRelations(fileId: string): Promise<MemoryRelation[]> {
  const file = await getFile(fileId)
  if (!file) return []
  const now = Date.now()
  return file.relatedMemoryIds.map((targetId) => ({
    id: `${fileId}--${targetId}`,
    sourceMemoryId: fileId,
    targetMemoryId: targetId,
    relationType: 'related' as const,
    enabled: true,
    createdAt: now
  }))
}

/**
 * 新增一条关联（写入双方的 relatedMemoryIds，保持双向一致）
 * @param sourceId 源文件 ID
 * @param targetId 目标文件 ID
 */
export async function createRelation(sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) throw new MemoryValidationError('不能关联文件自身')
  const files = await listFiles()
  const source = files.find((f) => f.id === sourceId)
  const target = files.find((f) => f.id === targetId)
  if (!source || !target) throw new MemoryValidationError('关联的记忆文件不存在')
  const next = files.map((f) => {
    if (f.id === sourceId && !f.relatedMemoryIds.includes(targetId)) {
      return { ...f, relatedMemoryIds: [...f.relatedMemoryIds, targetId] }
    }
    if (f.id === targetId && !f.relatedMemoryIds.includes(sourceId)) {
      return { ...f, relatedMemoryIds: [...f.relatedMemoryIds, sourceId] }
    }
    return f
  })
  await saveMemoryFiles(next)
  await appendChangeLog(sourceId, 'relation', `关联到「${target.name}」`)
  notifyUpdated(sourceId, 'relation')
}

/**
 * 取消一条关联（从双方移除）
 * @param sourceId 源文件 ID
 * @param targetId 目标文件 ID
 */
export async function removeRelation(sourceId: string, targetId: string): Promise<void> {
  const files = await listFiles()
  const next = files.map((f) => {
    if (f.id === sourceId) return { ...f, relatedMemoryIds: f.relatedMemoryIds.filter((x) => x !== targetId) }
    if (f.id === targetId) return { ...f, relatedMemoryIds: f.relatedMemoryIds.filter((x) => x !== sourceId) }
    return f
  })
  await saveMemoryFiles(next)
  await appendChangeLog(sourceId, 'relation', '取消关联')
  notifyUpdated(sourceId, 'relation')
}

// ============ 待确认记忆 ============

/** 读取待确认记忆（可按状态过滤） */
export async function getPendingMemories(status?: PendingMemory['status']): Promise<PendingMemory[]> {
  const all = await listPendingMemories()
  return status ? all.filter((p) => p.status === status) : all
}

/**
 * 确认一条待确认记忆：追加到目标文件内容（新版本），并标记已确认
 * @param id 待确认记忆 ID
 */
export async function confirmPendingMemory(id: string): Promise<void> {
  const all = await listPendingMemories()
  const item = all.find((p) => p.id === id)
  if (!item) throw new MemoryValidationError('待确认记忆不存在')
  if (item.targetFileId) {
    const file = await getFile(item.targetFileId)
    // 目标文件不存在（可能已被删除）：这是核心写入操作，不能伪装成功。
    if (!file) {
      throw new MemoryValidationError('目标记忆文件已不存在，无法写入。请改选目标文件或忽略该条。')
    }
    const section = item.targetSection ? `\n\n## ${item.targetSection}\n` : '\n\n'
    const appended = `${file.content}${section}- ${item.content}`
    await saveContent(item.targetFileId, appended, `确认待确认记忆：${item.summary}`)

    // 桥接：写入 user 类文件时，同步追加一条到旧扁平记忆（ag_memory），
    // 使其进入侧边栏对话的注入热路径，让记忆中心的确认真正影响智能体行为。
    if (file.type === 'user') {
      const { addMemory } = await import('./longterm')
      await addMemory(item.content, ['记忆中心', 'user.md'], item.sourceId).catch(() => undefined)
    }
  }
  await putPendingMemory({ ...item, status: 'confirmed' })
}

/**
 * 忽略一条待确认记忆（标记已忽略，不写入文件）
 * @param id 待确认记忆 ID
 */
export async function ignorePendingMemory(id: string): Promise<void> {
  const all = await listPendingMemories()
  const item = all.find((p) => p.id === id)
  if (!item) return
  await putPendingMemory({ ...item, status: 'ignored' })
}

/** 彻底删除一条待确认记忆 */
export async function removePendingMemory(id: string): Promise<void> {
  await deletePendingMemory(id)
}

// ============ 命中埋点（检索时记录，供命中率统计） ============

/**
 * 记录一次记忆检索命中（best-effort，供命中率统计）。
 *
 * 在对话检索记忆时调用：扫描「启用 + 允许模型读 + 记录命中日志」的文件，
 * 对每个参与检索的文件写一条命中日志，adopted 表示是否与查询有关键词重合。
 * 这是对热路径的最小侵入——失败静默，绝不阻断对话。
 *
 * 规模控制：命中日志随对话轮次累积；进入记忆中心时会按各文件的 retentionDays 清理过期日志
 * （见 pruneExpiredHitLogs）。未设保留期的文件视为永久保留，其日志仅在文件删除时清理；
 * 也可关闭该文件权限里的「记录命中日志」以停止写入。
 * @param query 用户查询
 * @param agent 触发检索的智能体标识
 */
export async function recordMemoryRetrieval(query: string, agent = 'assistant'): Promise<void> {
  const q = query.trim().toLowerCase()
  if (!q) return
  const files = await listFiles()
  // 查询词（长度≥2 的片段），用于粗粒度关键词重合判断
  const terms = q.split(/[\s，。、,.!?；;：:]+/).filter((t) => t.length >= 2)
  const now = Date.now()
  const candidates = files.filter(
    (f) => f.enabled && f.permissions.allowModelRead && f.permissions.recordHitLogs
  )
  const { putMemoryHitLog } = await import('../store/db')
  const { newId } = await import('../util/id')
  await Promise.all(
    candidates.map((f) => {
      const hay = `${f.name} ${f.description} ${f.content}`.toLowerCase()
      const adopted = terms.some((t) => hay.includes(t))
      return putMemoryHitLog({
        id: newId(),
        fileId: f.id,
        agent,
        querySummary: query.slice(0, 80),
        similarity: adopted ? 1 : 0,
        adopted,
        createdAt: now,
        durationMs: 0
      })
    })
  ).catch(() => undefined)
}

/**
 * 按各文件的 retentionDays 清理过期命中日志（best-effort，供页面加载时调用）。
 *
 * 仅处理设置了 retentionDays（>0）的文件：删除其早于 now - retentionDays 天的命中日志。
 * 未设保留期的文件不动（视为永久）。修改记录属审计，不在此清理。失败静默，返回删除总数。
 * 这样「保留期」字段真正生效，且把每轮对话累积的命中日志规模约束住。
 */
export async function pruneExpiredHitLogs(): Promise<number> {
  const files = await listFiles()
  const now = Date.now()
  const dayMs = 24 * 60 * 60 * 1000
  const { pruneMemoryHitLogsBefore } = await import('../store/db')
  const targets = files.filter((f) => typeof f.retentionDays === 'number' && f.retentionDays > 0)
  const counts = await Promise.all(
    targets.map((f) =>
      pruneMemoryHitLogsBefore(f.id, now - (f.retentionDays as number) * dayMs).catch(() => 0)
    )
  )
  return counts.reduce((s, n) => s + n, 0)
}

// ============ 命中率统计 ============

/**
 * 聚合某文件的命中/检索次数与命中率（优先用命中日志，无日志回退文件缓存字段）
 * @param fileId 文件 ID
 */
export async function getHitStats(
  fileId: string
): Promise<{ hits: number; retrievals: number; rate: number | null }> {
  const logs = await listMemoryHitLogs(fileId).catch(() => [])
  if (logs.length > 0) {
    const retrievals = logs.length
    const hits = logs.filter((l) => l.adopted).length
    return { hits, retrievals, rate: hits / retrievals }
  }
  const file = await getFile(fileId)
  const hits = file?.hitCount ?? 0
  const retrievals = file?.retrievalCount ?? 0
  return { hits, retrievals, rate: retrievals > 0 ? hits / retrievals : null }
}

/** 聚合全局命中率（所有文件）：命中日志优先，否则用文件缓存字段之和 */
export async function getGlobalHitRate(): Promise<number | null> {
  const logs = await listAllMemoryHitLogs().catch(() => [])
  if (logs.length > 0) {
    const hits = logs.filter((l) => l.adopted).length
    return hits / logs.length
  }
  const files = await listFiles()
  const hits = files.reduce((s, f) => s + (f.hitCount ?? 0), 0)
  const retrievals = files.reduce((s, f) => s + (f.retrievalCount ?? 0), 0)
  return retrievals > 0 ? hits / retrievals : null
}
