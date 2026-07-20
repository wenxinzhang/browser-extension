/**
 * 记忆中心状态 composable（模块级单例）
 *
 * 管理记忆文件列表、选中、待确认记忆、统计计算，并把增删改/启停/版本/关联/权限/建议
 * 等动作委托给 memoryService。统计与命中率全部动态计算，不写死。
 */
import { ref, computed } from 'vue'
import type {
  MemoryFile,
  MemoryVersion,
  MemoryChangeLog,
  MemoryRelation,
  PendingMemory,
  MemoryPermission,
  MemorySuggestion
} from '../../../core/types'
import * as memoryService from '../../../core/memory/memoryService'

// ============ 模块级状态 ============

/** 全部记忆文件 */
const files = ref<MemoryFile[]>([])
/** 待确认记忆（仅 pending 状态） */
const pending = ref<PendingMemory[]>([])
/** 全局命中率（null 表示无数据） */
const globalHitRate = ref<number | null>(null)
/** 是否已加载 */
const loaded = ref(false)
/** 加载中 */
const loading = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)

/** 当前选中文件 id */
const selectedId = ref<string | null>(null)
/** 搜索关键词 */
const search = ref('')
/** 是否处于编辑模式（详情面板） */
const editing = ref(false)

// ============ 计算属性 ============

/** 当前选中的文件对象 */
const selected = computed<MemoryFile | null>(
  () => files.value.find((f) => f.id === selectedId.value) ?? null
)

/** 应用搜索后的文件列表 */
const filtered = computed<MemoryFile[]>(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return files.value
  return files.value.filter((f) =>
    [f.name, f.description, f.content].join(' ').toLowerCase().includes(q)
  )
})

/** 顶部统计卡数值（全部动态计算） */
const overview = computed(() => {
  const total = files.value.length
  const pendingCount = pending.value.length
  const lastUpdated = files.value.reduce((max, f) => Math.max(max, f.updatedAt), 0)
  const highRisk = files.value.filter(
    (f) => f.riskLevel === 'L3' || f.riskLevel === 'L4' || f.riskLevel === 'L5'
  ).length
  return { total, pendingCount, lastUpdated, highRisk, hitRate: globalHitRate.value }
})

// ============ 动作 ============

/**
 * guard 结果：用判别式区分成功/失败。
 * 不能用「返回值是否为 undefined」判断成功——void 动作成功时返回值本就是 undefined，
 * 会与失败无法区分，导致成功后的 load() 被漏掉。故显式携带 ok 标记。
 */
type GuardResult<T> = { ok: true; value: T } | { ok: false }

/** 包裹异步操作，统一错误捕获；返回带成功标记的判别式结果 */
async function guard<T>(fn: () => Promise<T>): Promise<GuardResult<T>> {
  try {
    error.value = null
    return { ok: true, value: await fn() }
  } catch (e) {
    error.value = (e as Error)?.message ?? '操作失败'
    return { ok: false }
  }
}

/** 本会话是否已做过过期命中日志清理（仅首次进入时清一次，避免每次 load 都扫） */
let pruned = false

/** 加载文件列表 + 待确认 + 全局命中率 */
async function load(): Promise<void> {
  loading.value = true
  // 首次进入时按 retentionDays 清理过期命中日志（best-effort，不阻断加载）。
  // 放在读取命中率之前，使统计基于清理后的数据；失败静默。
  if (!pruned) {
    pruned = true
    await memoryService.pruneExpiredHitLogs().catch(() => 0)
  }
  await guard(async () => {
    const [list, pend, rate] = await Promise.all([
      memoryService.listFiles(),
      memoryService.getPendingMemories('pending'),
      memoryService.getGlobalHitRate()
    ])
    files.value = list
    pending.value = pend
    globalHitRate.value = rate
    // 默认选中首个文件；若当前选中已不存在则回退
    if (!selectedId.value || !list.some((f) => f.id === selectedId.value)) {
      selectedId.value = list[0]?.id ?? null
    }
  })
  loaded.value = true
  loading.value = false
}

/** 选中一个文件（切换选中时退出编辑态） */
function select(id: string | null): void {
  if (id !== selectedId.value) editing.value = false
  selectedId.value = id
}

/** 新建文件；成功返回新文件并选中，失败返回 undefined */
async function createFile(patch: Partial<MemoryFile>): Promise<MemoryFile | undefined> {
  const r = await guard(() => memoryService.createFile(patch))
  if (!r.ok) return undefined
  await load()
  selectedId.value = r.value.id
  return r.value
}

/** 更新文件元数据（不含内容） */
async function updateFile(
  id: string,
  patch: Omit<Partial<MemoryFile>, 'content' | 'currentVersion'>
): Promise<void> {
  const r = await guard(() => memoryService.updateFile(id, patch))
  if (r.ok) await load()
}

/** 保存文件内容（建新版本） */
async function saveContent(id: string, content: string, summary?: string): Promise<void> {
  const r = await guard(() => memoryService.saveContent(id, content, summary))
  // 不在此处改 editing：切文件由 select() 置 false、点「完成」由面板 toggle 置 false，
  // 保存是卸载后的 fire-and-forget；若这里再置 false，会在保存兑现时把用户刚重新打开的编辑器关掉。
  if (r.ok) await load()
}

/** 启用/停用文件 */
async function setEnabled(id: string, enabled: boolean): Promise<void> {
  const r = await guard(() => memoryService.setEnabled(id, enabled))
  if (r.ok) await load()
}

/** 删除文件（失败则不动选中态，避免静默切换到别的文件） */
async function removeFile(id: string): Promise<void> {
  const r = await guard(() => memoryService.deleteFile(id))
  if (!r.ok) return
  if (selectedId.value === id) selectedId.value = null
  await load()
}

/** 恢复到某版本；返回是否成功（供调用方决定是否关闭弹层） */
async function restoreVersion(fileId: string, versionId: string): Promise<boolean> {
  const r = await guard(() => memoryService.restoreVersion(fileId, versionId))
  if (r.ok) await load()
  return r.ok
}

/** 更新权限 */
async function updatePermissions(id: string, permissions: MemoryPermission): Promise<void> {
  const r = await guard(() => memoryService.updatePermissions(id, permissions))
  if (r.ok) await load()
}

/** 新增关联 */
async function createRelation(sourceId: string, targetId: string): Promise<void> {
  const r = await guard(() => memoryService.createRelation(sourceId, targetId))
  if (r.ok) await load()
}

/** 取消关联 */
async function removeRelation(sourceId: string, targetId: string): Promise<void> {
  const r = await guard(() => memoryService.removeRelation(sourceId, targetId))
  if (r.ok) await load()
}

/** 确认一条待确认记忆 */
async function confirmPending(id: string): Promise<void> {
  const r = await guard(() => memoryService.confirmPendingMemory(id))
  if (r.ok) await load()
}

/** 忽略一条待确认记忆 */
async function ignorePending(id: string): Promise<void> {
  const r = await guard(() => memoryService.ignorePendingMemory(id))
  if (r.ok) await load()
}

/** 读取某文件版本列表（详情面板按需调用，不进全局态） */
function getVersions(fileId: string): Promise<MemoryVersion[]> {
  return memoryService.getVersions(fileId)
}

/** 读取某文件修改记录 */
function getChangeLogs(fileId: string): Promise<MemoryChangeLog[]> {
  return memoryService.getChangeLogs(fileId)
}

/** 读取某文件关联 */
function getRelations(fileId: string): Promise<MemoryRelation[]> {
  return memoryService.getRelations(fileId)
}

/** 懒加载模型建议 */
function getModelSuggestions(fileId: string, signal?: AbortSignal): Promise<MemorySuggestion[]> {
  return memoryService.getModelSuggestions(fileId, signal)
}

/** 接受一条模型建议；返回是否成功（供调用方决定是否从列表移除） */
async function acceptSuggestion(fileId: string, suggestion: MemorySuggestion): Promise<boolean> {
  const r = await guard(() => memoryService.acceptSuggestion(fileId, suggestion))
  if (r.ok) await load()
  return r.ok
}

/** 记忆中心 composable */
export function useMemoryCenter() {
  return {
    // 状态
    files,
    pending,
    globalHitRate,
    loaded,
    loading,
    error,
    selectedId,
    search,
    editing,
    // 计算
    selected,
    filtered,
    overview,
    // 动作
    load,
    select,
    createFile,
    updateFile,
    saveContent,
    setEnabled,
    removeFile,
    restoreVersion,
    updatePermissions,
    createRelation,
    removeRelation,
    confirmPending,
    ignorePending,
    getVersions,
    getChangeLogs,
    getRelations,
    getModelSuggestions,
    acceptSuggestion
  }
}
