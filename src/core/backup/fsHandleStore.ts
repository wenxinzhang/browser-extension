/**
 * 目录句柄持久化 —— 文件系统访问 API 的 FileSystemDirectoryHandle 存取
 *
 * 句柄是可结构化克隆的特殊对象（不可 JSON 序列化），故不走 chrome.storage，而存独立的
 * 小 IndexedDB 库（与主库 db.ts 隔离，免动其版本迁移）。重开浏览器后句柄仍在，但权限可能
 * 失效——每次写盘前需 queryPermission，非 granted 时 requestPermission（需用户手势）。
 *
 * 仅在文档上下文（选项页）可用；Service Worker 无文件系统访问 API（见文档 §3）。
 */
import { openDB, type IDBPDatabase } from 'idb'

/** 独立库名与对象仓库 */
const DB_NAME = 'ag-fs-handles'
const STORE = 'handles'
/** 固定键：当前只持久化 memory.md 的备份目录一个句柄 */
const KEY = 'memory-backup-dir'

let dbPromise: Promise<IDBPDatabase> | null = null

/** 打开（惰性创建）句柄库 */
function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
      }
    })
  }
  return dbPromise
}

/** 保存目录句柄 */
export async function saveDirHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await getDb()
  await db.put(STORE, handle, KEY)
}

/** 读取已保存的目录句柄（无则 null） */
export async function loadDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await getDb()
  const h = (await db.get(STORE, KEY)) as FileSystemDirectoryHandle | undefined
  return h ?? null
}

/** 清除已保存的目录句柄 */
export async function clearDirHandle(): Promise<void> {
  const db = await getDb()
  await db.delete(STORE, KEY)
}

/** 权限模式 */
type PermMode = 'read' | 'readwrite'

/**
 * 查询句柄当前权限状态（'granted' | 'denied' | 'prompt'）。
 * queryPermission 在部分类型定义中缺失，做结构化兜底。
 * @param handle 目录句柄
 * @param mode 权限模式
 */
export async function queryHandlePermission(
  handle: FileSystemDirectoryHandle,
  mode: PermMode = 'readwrite'
): Promise<PermissionState> {
  const h = handle as unknown as {
    queryPermission?: (opts: { mode: PermMode }) => Promise<PermissionState>
  }
  if (!h.queryPermission) return 'prompt'
  return h.queryPermission({ mode })
}

/**
 * 申请句柄权限（需在用户手势中调用），返回是否已授予。
 * @param handle 目录句柄
 * @param mode 权限模式
 */
export async function requestHandlePermission(
  handle: FileSystemDirectoryHandle,
  mode: PermMode = 'readwrite'
): Promise<boolean> {
  const h = handle as unknown as {
    requestPermission?: (opts: { mode: PermMode }) => Promise<PermissionState>
  }
  if (!h.requestPermission) return false
  return (await h.requestPermission({ mode })) === 'granted'
}
