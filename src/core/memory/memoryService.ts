/**
 * 记忆中心服务层 —— 统一出口（barrel）
 *
 * 组件与 composable 只从这里导入，不直接引用子模块。实现按关注点拆分：
 * - memoryCore：安全校验、种子、读取、文件生命周期、版本、权限、审计工具
 * - memoryRelations：关联记忆、待确认记忆、命中率统计
 * - memorySuggestions：模型建议（懒加载）
 *
 * 与旧的扁平偏好记忆（core/memory/longterm.ts，键 ag_memory）并行，互不干扰。
 */
export {
  MemoryValidationError,
  scanSecrets,
  listFiles,
  buildMemoryFileContext,
  getFile,
  getVersions,
  getVersion,
  getChangeLogs,
  createFile,
  updateFile,
  saveContent,
  setEnabled,
  deleteFile,
  restoreVersion,
  updatePermissions
} from './memoryCore'

export {
  getRelations,
  createRelation,
  removeRelation,
  getPendingMemories,
  confirmPendingMemory,
  ignorePendingMemory,
  removePendingMemory,
  getHitStats,
  getGlobalHitRate,
  recordMemoryRetrieval,
  pruneExpiredHitLogs
} from './memoryRelations'

export { getModelSuggestions, acceptSuggestion } from './memorySuggestions'
