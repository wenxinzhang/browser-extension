/**
 * 运行日志页状态 composable（模块级单例）
 *
 * 一次性载入合并后的全量日志（埋点 + 聚合）到内存，筛选/分页/统计/分类计数全部在客户端
 * 由 computed 动态计算（与 skills/useSkillsAdmin 同构）。埋点新日志通过 onRunLog 事件即时
 * 追加（无需轮询），符合"实时更新"的轻量方案。
 */
import { ref, computed } from 'vue'
import type {
  RunLog,
  LogCategory,
  LogLevel,
  LogStatus,
  RunLogQuery
} from '../../../core/types'
import * as runLogService from '../../../core/log/runLogService'
import { onRunLog } from '../../../core/log/runLogger'
import {
  filterLogs,
  sortLogs,
  computeCategoryCounts,
  computeStats,
  computeTotalPages,
  paginate,
  clampPage
} from './logFilter'

// ============ 模块级状态 ============

/** 合并后的全量日志（倒序） */
const all = ref<RunLog[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 加载中 */
const loading = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)
/** 保留天数（读配置，展示用） */
const retentionDays = ref(30)

/** 分类筛选（null 表示未选具体分类=全部；页面默认选 conversation） */
const category = ref<LogCategory>('conversation')
/** 搜索关键词（组件防抖后写入） */
const search = ref('')
/** 级别筛选 */
const level = ref<LogLevel | 'all'>('all')
/** 状态筛选 */
const status = ref<LogStatus | 'all'>('all')
/** 模块筛选 */
const moduleFilter = ref<string>('all')
/** 开始时间（毫秒，含） */
const startTime = ref<number | null>(null)
/** 结束时间（毫秒，含） */
const endTime = ref<number | null>(null)

/** 当前选中日志 id（详情抽屉） */
const selectedId = ref<string | null>(null)
/** 当前页 */
const page = ref(1)
/** 每页条数 */
const pageSize = ref(10)

/** 待查看的新日志数（用户不在第 1 页/已滚动时提示，不强制插入） */
const pendingNewCount = ref(0)
/** 事件取消订阅句柄 */
let offRunLog: (() => void) | null = null

// ============ 计算属性 ============

/** 组装当前查询条件（供过滤纯函数） */
function buildQuery(overrides: Partial<RunLogQuery> = {}): Partial<RunLogQuery> {
  return {
    category: category.value,
    keyword: search.value || undefined,
    level: level.value === 'all' ? undefined : level.value,
    status: status.value === 'all' ? undefined : status.value,
    module: moduleFilter.value === 'all' ? undefined : moduleFilter.value,
    startTime: startTime.value ?? undefined,
    endTime: endTime.value ?? undefined,
    ...overrides
  }
}

/** 各分类数量（联动"除分类外"的其它筛选，随筛选变化） */
const categoryCounts = computed(() =>
  computeCategoryCounts(filterLogs(all.value, buildQuery({ category: undefined })))
)

/** 顶部统计（今日维度） */
const stats = computed(() => computeStats(all.value, retentionDays.value))

/** 全部可选模块（供模块筛选下拉，动态取自数据） */
const modules = computed<string[]>(() => {
  const set = new Set<string>()
  for (const l of all.value) if (l.module) set.add(l.module)
  return [...set].sort()
})

/** 应用全部筛选后的日志（未分页，倒序） */
const filtered = computed<RunLog[]>(() => sortLogs(filterLogs(all.value, buildQuery()), 'desc'))

/** 总页数（至少 1 页） */
const totalPages = computed(() => computeTotalPages(filtered.value.length, pageSize.value))

/** 当前页数据 */
const paged = computed<RunLog[]>(() => paginate(filtered.value, page.value, pageSize.value))

/** 当前选中日志对象 */
const selected = computed<RunLog | null>(() => all.value.find((l) => l.id === selectedId.value) ?? null)

// ============ 动作 ============

/** 载入全量日志 + 保留天数 */
async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    // 先按保留期清理过期日志，再读取全量，避免内存无限增长（清理失败不阻断读取）
    await runLogService.pruneByRetention().catch(() => 0)
    const [logs, days] = await Promise.all([
      runLogService.loadAllLogs(),
      runLogService.getRetentionPolicy()
    ])
    all.value = logs
    retentionDays.value = days
    pendingNewCount.value = 0
  } catch (e) {
    error.value = (e as Error)?.message ?? '加载运行日志失败'
  }
  loaded.value = true
  loading.value = false
  subscribe()
}

/** 订阅埋点新日志（实时）。用户在第 1 页且倒序时即时插入，否则仅累计提示数 */
function subscribe(): void {
  if (offRunLog) return
  offRunLog = onRunLog((log) => {
    if (page.value === 1) {
      // 插入到全量头部（保持倒序）；computed 会自动反映到当前页
      all.value = [log, ...all.value]
    } else {
      pendingNewCount.value++
    }
  })
}

/** 卸载时取消订阅 */
function dispose(): void {
  offRunLog?.()
  offRunLog = null
}

/** 手动刷新（重新载入并清空新日志提示） */
async function refresh(): Promise<void> {
  await load()
}

/** 选中一条日志 */
function select(id: string | null): void {
  selectedId.value = id
}

/** 切换分类（回第 1 页） */
function setCategory(c: LogCategory): void {
  category.value = c
  page.value = 1
}

/** 任一筛选变更（回第 1 页） */
function onFilterChanged(): void {
  page.value = 1
}

/** 重置全部筛选 */
function resetFilters(): void {
  search.value = ''
  level.value = 'all'
  status.value = 'all'
  moduleFilter.value = 'all'
  startTime.value = null
  endTime.value = null
  page.value = 1
}

/** 跳转页码（夹在合法范围） */
function goPage(p: number): void {
  page.value = clampPage(p, totalPages.value)
}

/** 设置每页条数（回第 1 页） */
function setPageSize(n: number): void {
  pageSize.value = n
  page.value = 1
}

/** 运行日志页 composable */
export function useRunLogs() {
  return {
    // 状态
    all,
    loaded,
    loading,
    error,
    retentionDays,
    category,
    search,
    level,
    status,
    moduleFilter,
    startTime,
    endTime,
    selectedId,
    page,
    pageSize,
    pendingNewCount,
    // 计算
    categoryCounts,
    stats,
    modules,
    filtered,
    paged,
    totalPages,
    selected,
    buildQuery,
    // 动作
    load,
    refresh,
    dispose,
    select,
    setCategory,
    onFilterChanged,
    resetFilters,
    goPage,
    setPageSize
  }
}
