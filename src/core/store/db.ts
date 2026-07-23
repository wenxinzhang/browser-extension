/**
 * IndexedDB 存储层
 *
 * 会话线程（Thread）与消息（Message）持久化。消息量大，不适合 chrome.storage。
 * 用 idb 封装原生 IndexedDB，提供类型化访问。
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  Thread,
  Message,
  Task,
  AgentStep,
  SkillRunLog,
  MemoryVersion,
  MemoryChangeLog,
  MemoryHitLog,
  PendingMemory,
  PendingPlaybook,
  ToolRunLog,
  ToolChangeLog,
  RunLog,
  SecurityPolicyRule,
  SecurityPolicyVersion,
  KbDocument,
  KbChunk,
  SkillPackage
} from '../types'

/**
 * 去响应式化：把（可能是 Vue reactive Proxy 的）对象转为纯数据快照。
 *
 * IndexedDB 的结构化克隆无法克隆 Proxy 等非纯对象，会抛 DataCloneError。
 * 本项目入库类型均为 JSON 可无损往返的纯数据（字符串/数字/数组/嵌套纯对象，
 * 无 Date/Map/Set/二进制），故用 JSON 往返生成纯净快照后再写库。
 * @param value 待写入的对象
 */
export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 数据库结构定义 */
interface AgentDB extends DBSchema {
  threads: {
    key: string
    value: Thread
    indexes: { 'by-updated': number }
  }
  messages: {
    key: string
    value: Message & { threadId: string }
    indexes: { 'by-thread': string }
  }
  tasks: {
    key: string
    value: Task
    indexes: { 'by-thread': string; 'by-updated': number }
  }
  taskSteps: {
    key: string
    value: AgentStep & { taskId: string }
    indexes: { 'by-task': string }
  }
  skillLogs: {
    key: string
    value: SkillRunLog
    indexes: { 'by-skill': string; 'by-ran': number }
  }
  memoryVersions: {
    key: string
    value: MemoryVersion
    indexes: { 'by-file': string; 'by-created': number }
  }
  memoryChangeLogs: {
    key: string
    value: MemoryChangeLog
    indexes: { 'by-file': string; 'by-created': number }
  }
  memoryHitLogs: {
    key: string
    value: MemoryHitLog
    indexes: { 'by-file': string; 'by-created': number }
  }
  pendingMemories: {
    key: string
    value: PendingMemory
    indexes: { 'by-status': string; 'by-created': number }
  }
  pendingPlaybooks: {
    key: string
    value: PendingPlaybook
    indexes: { 'by-status': string; 'by-created': number }
  }
  toolRunLogs: {
    key: string
    value: ToolRunLog
    indexes: { 'by-tool': string; 'by-ran': number }
  }
  toolChangeLogs: {
    key: string
    value: ToolChangeLog
    indexes: { 'by-tool': string; 'by-created': number }
  }
  runLogs: {
    key: string
    value: RunLog
    indexes: { 'by-category': string; 'by-started': number; 'by-session': string }
  }
  securityPolicies: {
    key: string
    value: SecurityPolicyRule
    indexes: { 'by-category': string; 'by-priority': number; 'by-updated': string }
  }
  securityPolicyVersions: {
    key: string
    value: SecurityPolicyVersion
    indexes: { 'by-policy': string; 'by-created': number }
  }
  kbDocs: {
    key: string
    value: KbDocument
    indexes: { 'by-updated': number }
  }
  kbChunks: {
    key: string
    value: KbChunk
    indexes: { 'by-doc': string }
  }
  skillPackages: {
    key: string
    value: SkillPackage
    indexes: { 'by-source': string; 'by-updated': string }
  }
}

const DB_NAME = 'ag-agent-db'
const DB_VERSION = 10

let dbPromise: Promise<IDBPDatabase<AgentDB>> | null = null

/** 获取（惰性初始化）数据库实例 */
function getDB(): Promise<IDBPDatabase<AgentDB>> {
  if (!dbPromise) {
    dbPromise = openDB<AgentDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const threads = db.createObjectStore('threads', { keyPath: 'id' })
          threads.createIndex('by-updated', 'updatedAt')

          const messages = db.createObjectStore('messages', { keyPath: 'id' })
          messages.createIndex('by-thread', 'threadId')
        }
        if (oldVersion < 2) {
          const tasks = db.createObjectStore('tasks', { keyPath: 'id' })
          tasks.createIndex('by-thread', 'threadId')
          tasks.createIndex('by-updated', 'updatedAt')

          const steps = db.createObjectStore('taskSteps', { keyPath: 'id' })
          steps.createIndex('by-task', 'taskId')
        }
        if (oldVersion < 3) {
          const skillLogs = db.createObjectStore('skillLogs', { keyPath: 'id' })
          skillLogs.createIndex('by-skill', 'skillId')
          skillLogs.createIndex('by-ran', 'ranAt')
        }
        if (oldVersion < 4) {
          // 记忆中心：文件版本 / 修改记录 / 命中日志 / 待确认记忆
          const versions = db.createObjectStore('memoryVersions', { keyPath: 'id' })
          versions.createIndex('by-file', 'fileId')
          versions.createIndex('by-created', 'createdAt')

          const changeLogs = db.createObjectStore('memoryChangeLogs', { keyPath: 'id' })
          changeLogs.createIndex('by-file', 'fileId')
          changeLogs.createIndex('by-created', 'createdAt')

          const hitLogs = db.createObjectStore('memoryHitLogs', { keyPath: 'id' })
          hitLogs.createIndex('by-file', 'fileId')
          hitLogs.createIndex('by-created', 'createdAt')

          const pending = db.createObjectStore('pendingMemories', { keyPath: 'id' })
          pending.createIndex('by-status', 'status')
          pending.createIndex('by-created', 'createdAt')
        }
        if (oldVersion < 5) {
          // 工具权限：运行日志 / 配置变更审计
          const toolLogs = db.createObjectStore('toolRunLogs', { keyPath: 'id' })
          toolLogs.createIndex('by-tool', 'toolId')
          toolLogs.createIndex('by-ran', 'ranAt')

          const toolChanges = db.createObjectStore('toolChangeLogs', { keyPath: 'id' })
          toolChanges.createIndex('by-tool', 'toolId')
          toolChanges.createIndex('by-created', 'createdAt')
        }
        if (oldVersion < 6) {
          // 运行日志：执行热路径轻量埋点写入（聚合数据不落库，运行时构造）
          const runLogs = db.createObjectStore('runLogs', { keyPath: 'id' })
          runLogs.createIndex('by-category', 'category')
          runLogs.createIndex('by-started', 'startedAt')
          runLogs.createIndex('by-session', 'sessionId')
        }
        if (oldVersion < 7) {
          // 安全策略：多策略 CRUD 实体 + 版本快照（全局 SecurityPolicy 基线仍存 chrome.storage）
          const policies = db.createObjectStore('securityPolicies', { keyPath: 'id' })
          policies.createIndex('by-category', 'category')
          policies.createIndex('by-priority', 'priority')
          policies.createIndex('by-updated', 'updatedAt')

          const policyVersions = db.createObjectStore('securityPolicyVersions', { keyPath: 'id' })
          policyVersions.createIndex('by-policy', 'policyId')
          policyVersions.createIndex('by-created', 'createdAt')
        }
        if (oldVersion < 8) {
          // 知识库：文档元数据 + 分块正文（本地 RAG，v1 关键词检索）
          const kbDocs = db.createObjectStore('kbDocs', { keyPath: 'id' })
          kbDocs.createIndex('by-updated', 'updatedAt')

          const kbChunks = db.createObjectStore('kbChunks', { keyPath: 'id' })
          kbChunks.createIndex('by-doc', 'docId')
        }
        if (oldVersion < 9) {
          // 任务剧本：成功任务自动捕获的待确认剧本草稿（与正式技能列表隔离）
          const pendingPlaybooks = db.createObjectStore('pendingPlaybooks', { keyPath: 'id' })
          pendingPlaybooks.createIndex('by-status', 'status')
          pendingPlaybooks.createIndex('by-created', 'createdAt')
        }
        if (oldVersion < 10) {
          // Skill 文件包镜像：磁盘为事实源，此为运行时随时可读的工作副本（key=code）
          const skillPackages = db.createObjectStore('skillPackages', { keyPath: 'code' })
          skillPackages.createIndex('by-source', 'source')
          skillPackages.createIndex('by-updated', 'updatedAt')
        }
      }
    })
  }
  return dbPromise
}

// ============ 会话线程 ============

/** 获取所有会话线程，按更新时间倒序 */
export async function listThreads(): Promise<Thread[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('threads', 'by-updated')
  return all.reverse()
}

/** 保存（新增或更新）会话线程 */
export async function putThread(thread: Thread): Promise<void> {
  const db = await getDB()
  await db.put('threads', toPlain(thread))
}

/** 删除会话线程及其全部消息 */
export async function deleteThread(threadId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['threads', 'messages'], 'readwrite')
  await tx.objectStore('threads').delete(threadId)
  const msgStore = tx.objectStore('messages')
  const keys = await msgStore.index('by-thread').getAllKeys(threadId)
  await Promise.all(keys.map((key) => msgStore.delete(key)))
  await tx.done
}

// ============ 消息 ============

/** 获取某会话的全部消息，按时间正序 */
export async function listMessages(threadId: string): Promise<Message[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('messages', 'by-thread', threadId)
  return all.sort((a, b) => a.createdAt - b.createdAt)
}

/** 保存（新增或更新）一条消息 */
export async function putMessage(threadId: string, message: Message): Promise<void> {
  const db = await getDB()
  await db.put('messages', toPlain({ ...message, threadId }))
}

/** 删除一条消息 */
export async function deleteMessage(messageId: string): Promise<void> {
  const db = await getDB()
  await db.delete('messages', messageId)
}

// ============ 任务 ============

/** 保存（新增或更新）一个任务 */
export async function putTask(task: Task): Promise<void> {
  const db = await getDB()
  await db.put('tasks', toPlain(task))
}

/** 获取某会话的全部任务，按更新时间倒序 */
export async function listTasks(threadId: string): Promise<Task[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('tasks', 'by-thread', threadId)
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 保存（新增或更新）一个任务步骤 */
export async function putTaskStep(taskId: string, step: AgentStep): Promise<void> {
  const db = await getDB()
  await db.put('taskSteps', toPlain({ ...step, taskId }))
}

/** 获取某任务的全部步骤，按时间正序 */
export async function listTaskSteps(taskId: string): Promise<AgentStep[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('taskSteps', 'by-task', taskId)
  return all.sort((a, b) => a.createdAt - b.createdAt)
}

/** 删除一个任务及其全部步骤 */
export async function deleteTask(taskId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['tasks', 'taskSteps'], 'readwrite')
  await tx.objectStore('tasks').delete(taskId)
  const stepStore = tx.objectStore('taskSteps')
  const keys = await stepStore.index('by-task').getAllKeys(taskId)
  await Promise.all(keys.map((key) => stepStore.delete(key)))
  await tx.done
}

// ============ 技能运行日志 ============

/** 保存（新增或更新）一条技能运行日志 */
export async function putSkillLog(log: SkillRunLog): Promise<void> {
  const db = await getDB()
  await db.put('skillLogs', toPlain(log))
}

/** 获取某技能的运行日志，按时间倒序 */
export async function listSkillLogs(skillId: string): Promise<SkillRunLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('skillLogs', 'by-skill', skillId)
  return all.sort((a, b) => b.ranAt - a.ranAt)
}

/** 获取全部技能运行日志（运行日志聚合用） */
export async function listAllSkillLogs(): Promise<SkillRunLog[]> {
  const db = await getDB()
  const all = await db.getAll('skillLogs')
  return all.sort((a, b) => b.ranAt - a.ranAt)
}

/** 获取全部消息（跨会话，运行日志聚合用） */
export async function listAllMessages(): Promise<(Message & { threadId: string })[]> {
  const db = await getDB()
  return db.getAll('messages')
}

/** 获取全部任务步骤（跨任务，运行日志聚合用） */
export async function listAllTaskSteps(): Promise<(AgentStep & { taskId: string })[]> {
  const db = await getDB()
  return db.getAll('taskSteps')
}

/** 统计某技能近 N 天的调用/成功/失败次数与最近运行时间 */
export async function aggregateSkillStats(
  skillId: string,
  days = 7
): Promise<{ invocations: number; successes: number; failures: number; lastRunAt?: number }> {
  const logs = await listSkillLogs(skillId)
  const since = Date.now() - days * 24 * 60 * 60 * 1000
  const recent = logs.filter((l) => l.ranAt >= since)
  return {
    invocations: recent.length,
    successes: recent.filter((l) => l.status === 'success').length,
    failures: recent.filter((l) => l.status === 'failed' || l.status === 'timeout').length,
    lastRunAt: logs[0]?.ranAt
  }
}

/** 删除某技能的全部运行日志（技能删除时清理） */
export async function deleteSkillLogs(skillId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('skillLogs', 'readwrite')
  const keys = await tx.store.index('by-skill').getAllKeys(skillId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

// ============ 记忆版本 ============

/** 保存（新增或更新）一个记忆版本 */
export async function putMemoryVersion(version: MemoryVersion): Promise<void> {
  const db = await getDB()
  await db.put('memoryVersions', toPlain(version))
}

/** 获取某文件的全部版本，按创建时间倒序（最新在前） */
export async function listMemoryVersions(fileId: string): Promise<MemoryVersion[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('memoryVersions', 'by-file', fileId)
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 删除某文件的全部版本（文件删除时清理） */
export async function deleteMemoryVersions(fileId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('memoryVersions', 'readwrite')
  const keys = await tx.store.index('by-file').getAllKeys(fileId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

// ============ 记忆修改记录 ============

/** 保存一条记忆修改记录 */
export async function putMemoryChangeLog(log: MemoryChangeLog): Promise<void> {
  const db = await getDB()
  await db.put('memoryChangeLogs', toPlain(log))
}

/** 获取某文件的修改记录，按时间倒序 */
export async function listMemoryChangeLogs(fileId: string): Promise<MemoryChangeLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('memoryChangeLogs', 'by-file', fileId)
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 删除某文件的全部修改记录（文件删除时清理） */
export async function deleteMemoryChangeLogs(fileId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('memoryChangeLogs', 'readwrite')
  const keys = await tx.store.index('by-file').getAllKeys(fileId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

// ============ 记忆命中日志 ============

/** 保存一条记忆命中日志（检索埋点，best-effort） */
export async function putMemoryHitLog(log: MemoryHitLog): Promise<void> {
  const db = await getDB()
  await db.put('memoryHitLogs', toPlain(log))
}

/** 获取某文件的命中日志，按时间倒序 */
export async function listMemoryHitLogs(fileId: string): Promise<MemoryHitLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('memoryHitLogs', 'by-file', fileId)
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 获取全部命中日志（用于全局命中率聚合） */
export async function listAllMemoryHitLogs(): Promise<MemoryHitLog[]> {
  const db = await getDB()
  return db.getAll('memoryHitLogs')
}

/** 删除某文件的全部命中日志（文件删除时清理） */
export async function deleteMemoryHitLogs(fileId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('memoryHitLogs', 'readwrite')
  const keys = await tx.store.index('by-file').getAllKeys(fileId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

/**
 * 删除某文件中早于 cutoff 的命中日志（按保留期清理），返回删除条数。
 * 用游标遍历 by-file 索引，仅删除 createdAt < cutoff 的记录，保留较新的。
 * @param fileId 文件 ID
 * @param cutoff 时间戳分界点；createdAt 严格小于它的记录会被删除，等于该值的记录保留
 */
export async function pruneMemoryHitLogsBefore(fileId: string, cutoff: number): Promise<number> {
  const db = await getDB()
  const tx = db.transaction('memoryHitLogs', 'readwrite')
  let cursor = await tx.store.index('by-file').openCursor(fileId)
  let deleted = 0
  while (cursor) {
    if (cursor.value.createdAt < cutoff) {
      await cursor.delete()
      deleted++
    }
    cursor = await cursor.continue()
  }
  await tx.done
  return deleted
}

// ============ 待确认记忆 ============

/** 保存（新增或更新）一条待确认记忆 */
export async function putPendingMemory(item: PendingMemory): Promise<void> {
  const db = await getDB()
  await db.put('pendingMemories', toPlain(item))
}

/** 获取全部待确认记忆，按创建时间倒序 */
export async function listPendingMemories(): Promise<PendingMemory[]> {
  const db = await getDB()
  const all = await db.getAll('pendingMemories')
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 删除一条待确认记忆 */
export async function deletePendingMemory(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('pendingMemories', id)
}

// ============ 待确认剧本 ============

/** 保存（新增或更新）一条待确认剧本 */
export async function putPendingPlaybook(item: PendingPlaybook): Promise<void> {
  const db = await getDB()
  await db.put('pendingPlaybooks', toPlain(item))
}

/**
 * 获取待确认（status==='pending'）剧本，按创建时间倒序。
 * 只返回 pending：已转正（confirmed）/已忽略（ignored）的残留记录不参与展示与去重合并，
 * 避免转正后 delete 失败的孤儿草稿被再次命中合并或重复转正。
 */
export async function listPendingPlaybooks(): Promise<PendingPlaybook[]> {
  const db = await getDB()
  const all = await db.getAll('pendingPlaybooks')
  return all.filter((p) => p.status === 'pending').sort((a, b) => b.createdAt - a.createdAt)
}

/** 删除一条待确认剧本 */
export async function deletePendingPlaybook(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('pendingPlaybooks', id)
}

// ============ 工具运行日志 ============

/** 保存（新增或更新）一条工具运行日志 */
export async function putToolRunLog(log: ToolRunLog): Promise<void> {
  const db = await getDB()
  await db.put('toolRunLogs', toPlain(log))
}

/** 获取某工具的运行日志，按时间倒序 */
export async function listToolRunLogs(toolId: string): Promise<ToolRunLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('toolRunLogs', 'by-tool', toolId)
  return all.sort((a, b) => b.ranAt - a.ranAt)
}

/** 获取全部工具运行日志（用于全局今日调用聚合） */
export async function listAllToolRunLogs(): Promise<ToolRunLog[]> {
  const db = await getDB()
  return db.getAll('toolRunLogs')
}

/** 统计某工具近 N 天的调用/成功/失败次数与最近运行时间 */
export async function aggregateToolStats(
  toolId: string,
  days = 7
): Promise<{ invocations: number; successes: number; failures: number; lastRunAt?: number }> {
  const logs = await listToolRunLogs(toolId)
  const since = Date.now() - days * 24 * 60 * 60 * 1000
  const recent = logs.filter((l) => l.ranAt >= since)
  return {
    invocations: recent.length,
    successes: recent.filter((l) => l.status === 'success').length,
    failures: recent.filter((l) => l.status === 'failed' || l.status === 'timeout').length,
    lastRunAt: logs[0]?.ranAt
  }
}

/**
 * 按 toolId 聚合「今日调用次数」与「最近运行时间」（本地自然日起算）
 *
 * 全量扫描 toolRunLogs 一次，返回 Map，供工具列表批量回填，避免逐工具查询。
 */
export async function aggregateTodayToolStats(): Promise<Map<string, { today: number; lastRunAt: number }>> {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const dayStart = start.getTime()
  const all = await listAllToolRunLogs()
  const map = new Map<string, { today: number; lastRunAt: number }>()
  for (const l of all) {
    const cur = map.get(l.toolId) ?? { today: 0, lastRunAt: 0 }
    if (l.ranAt >= dayStart) cur.today++
    if (l.ranAt > cur.lastRunAt) cur.lastRunAt = l.ranAt
    map.set(l.toolId, cur)
  }
  return map
}

/** 删除某工具的全部运行日志（工具删除时清理） */
export async function deleteToolRunLogs(toolId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('toolRunLogs', 'readwrite')
  const keys = await tx.store.index('by-tool').getAllKeys(toolId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

// ============ 工具配置变更审计 ============

/** 保存一条工具/安全策略配置变更审计（best-effort） */
export async function putToolChangeLog(log: ToolChangeLog): Promise<void> {
  const db = await getDB()
  await db.put('toolChangeLogs', toPlain(log))
}

/** 获取某工具的变更审计，按时间倒序 */
export async function listToolChangeLogs(toolId: string): Promise<ToolChangeLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('toolChangeLogs', 'by-tool', toolId)
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 获取全部工具变更审计（用于审计总览） */
export async function listAllToolChangeLogs(): Promise<ToolChangeLog[]> {
  const db = await getDB()
  const all = await db.getAll('toolChangeLogs')
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

/** 删除某工具的全部变更审计（工具删除时清理） */
export async function deleteToolChangeLogs(toolId: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('toolChangeLogs', 'readwrite')
  const keys = await tx.store.index('by-tool').getAllKeys(toolId)
  await Promise.all(keys.map((key) => tx.store.delete(key)))
  await tx.done
}

// ============ 运行日志（埋点写入） ============

/** 写入一条运行日志（埋点） */
export async function putRunLog(log: RunLog): Promise<void> {
  const db = await getDB()
  await db.put('runLogs', toPlain(log))
}

/** 获取全部埋点运行日志（按开始时间倒序）；聚合数据由 service 另行合并 */
export async function listAllRunLogs(): Promise<RunLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('runLogs', 'by-started')
  return all.reverse()
}

/** 按会话获取埋点运行日志（执行链路串联用） */
export async function listRunLogsBySession(sessionId: string): Promise<RunLog[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('runLogs', 'by-session', sessionId)
  return all.sort((a, b) => a.startedAt - b.startedAt)
}

/** 按 id 获取一条埋点运行日志 */
export async function getRunLog(id: string): Promise<RunLog | undefined> {
  const db = await getDB()
  return db.get('runLogs', id)
}

/** 删除早于 cutoff（毫秒时间戳）的埋点运行日志，返回删除条数（保留期清理用） */
export async function pruneRunLogsBefore(cutoff: number): Promise<number> {
  const db = await getDB()
  const tx = db.transaction('runLogs', 'readwrite')
  const idx = tx.store.index('by-started')
  let removed = 0
  // 遍历早于 cutoff 的键区间并逐条删除
  let cursor = await idx.openCursor(IDBKeyRange.upperBound(cutoff, true))
  while (cursor) {
    await cursor.delete()
    removed++
    cursor = await cursor.continue()
  }
  await tx.done
  return removed
}

// ============ 安全策略（多策略 CRUD） ============

/** 保存（新增或更新）一条安全策略 */
export async function putSecurityPolicy(policy: SecurityPolicyRule): Promise<void> {
  const db = await getDB()
  await db.put('securityPolicies', toPlain(policy))
}

/** 获取全部安全策略（按优先级升序，越小越先） */
export async function listSecurityPolicies(): Promise<SecurityPolicyRule[]> {
  const db = await getDB()
  const all = await db.getAll('securityPolicies')
  return all.sort((a, b) => a.priority - b.priority)
}

/** 按 id 获取一条安全策略 */
export async function getSecurityPolicyRule(id: string): Promise<SecurityPolicyRule | undefined> {
  const db = await getDB()
  return db.get('securityPolicies', id)
}

/** 删除一条安全策略及其全部版本快照 */
export async function deleteSecurityPolicy(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['securityPolicies', 'securityPolicyVersions'], 'readwrite')
  await tx.objectStore('securityPolicies').delete(id)
  const verStore = tx.objectStore('securityPolicyVersions')
  const keys = await verStore.index('by-policy').getAllKeys(id)
  await Promise.all(keys.map((key) => verStore.delete(key)))
  await tx.done
}

/** 保存一条策略版本快照 */
export async function putSecurityPolicyVersion(version: SecurityPolicyVersion): Promise<void> {
  const db = await getDB()
  await db.put('securityPolicyVersions', toPlain(version))
}

/** 获取某策略的全部版本快照（按创建时间倒序） */
export async function listSecurityPolicyVersions(policyId: string): Promise<SecurityPolicyVersion[]> {
  const db = await getDB()
  const all = await db.getAllFromIndex('securityPolicyVersions', 'by-policy', policyId)
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

// ============ Skill 文件包镜像（运行时工作副本，磁盘为事实源） ============

/** 获取全部技能文件包镜像 */
export async function listSkillPackages(): Promise<SkillPackage[]> {
  const db = await getDB()
  return db.getAll('skillPackages')
}

/** 按 code 获取一个技能文件包镜像 */
export async function getSkillPackage(code: string): Promise<SkillPackage | undefined> {
  const db = await getDB()
  return db.get('skillPackages', code)
}

/** 保存（新增或更新）一个技能文件包镜像 */
export async function putSkillPackage(pkg: SkillPackage): Promise<void> {
  const db = await getDB()
  await db.put('skillPackages', toPlain(pkg))
}

/** 删除一个技能文件包镜像 */
export async function deleteSkillPackage(code: string): Promise<void> {
  const db = await getDB()
  await db.delete('skillPackages', code)
}

/** 批量覆盖写入技能文件包镜像（迁移/磁盘全量同步用） */
export async function bulkPutSkillPackages(pkgs: SkillPackage[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('skillPackages', 'readwrite')
  await Promise.all(pkgs.map((p) => tx.store.put(toPlain(p))))
  await tx.done
}
