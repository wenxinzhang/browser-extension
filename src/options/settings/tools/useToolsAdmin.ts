/**
 * 工具权限管理台状态 composable（模块级单例）
 *
 * 管理工具列表、筛选（分类/搜索/类型/风险/状态）、分页与选中，
 * 并把增删改/启停/权限/测试等动作委托给 toolAdmin。统计与分类数量全部由列表动态计算。
 */
import { ref, computed } from 'vue'
import type { ToolConfig } from '../../../core/types'
import * as toolAdmin from '../../../core/tools/toolAdmin'
import { syncToolMemory } from '../../../core/memory/memorySync'
import {
  filterTools,
  computeCategoryCounts,
  computeOverview,
  computeTotalPages,
  paginate,
  clampPage,
  type CategoryFilter,
  type TypeFilter,
  type RiskFilter,
  type StatusFilter
} from './toolFilter'

// 供组件继续从本模块导入筛选类型
export type { CategoryFilter, TypeFilter, RiskFilter, StatusFilter } from './toolFilter'
export { isHighRisk } from './toolFilter'

// ============ 模块级状态 ============

/** 全部工具（真实 + 自建） */
const all = ref<ToolConfig[]>([])
const loaded = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)

/** 当前分类筛选（默认“全部”——真实工具只落页面/浏览器两类，默认 CLI 会空） */
const category = ref<CategoryFilter>('all')
const search = ref('')
const typeFilter = ref<TypeFilter>('all')
const riskFilter = ref<RiskFilter>('all')
const statusFilter = ref<StatusFilter>('all')

const selectedId = ref<string | null>(null)
const page = ref(1)
const pageSize = ref(10)

// ============ 计算属性 ============

const categoryCounts = computed(() => computeCategoryCounts(all.value))
const overview = computed(() => computeOverview(all.value))

const filtered = computed<ToolConfig[]>(() =>
  filterTools(all.value, {
    category: category.value,
    search: search.value,
    type: typeFilter.value,
    risk: riskFilter.value,
    status: statusFilter.value
  })
)

const totalPages = computed(() => computeTotalPages(filtered.value.length, pageSize.value))
const paged = computed<ToolConfig[]>(() => paginate(filtered.value, page.value, pageSize.value))
const selected = computed<ToolConfig | null>(
  () => all.value.find((t) => t.id === selectedId.value) ?? null
)

// ============ 动作 ============

/** 包裹异步操作，统一 loading 与错误捕获 */
async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    error.value = null
    return await fn()
  } catch (e) {
    error.value = (e as Error)?.message ?? '操作失败'
    return undefined
  }
}

/** 加载全部工具 */
async function load(): Promise<void> {
  loading.value = true
  const ok = await guard(async () => {
    all.value = await toolAdmin.list()
    if (selectedId.value && !all.value.some((t) => t.id === selectedId.value)) {
      selectedId.value = null
    }
    return true
  })
  loaded.value = true
  loading.value = false
  // 仅在本次加载成功时同步到 tool-memory.md（供模型上下文）——失败时 all 为空/陈旧，
  // 若照常同步会把记忆文件覆盖成"当前无工具"并注入模型，故跳过。同步失败不阻断管理台。
  if (ok) void syncToolMemory(all.value).catch((e) => console.warn('[AG] 同步工具记忆失败', e))
}

function select(id: string | null): void {
  selectedId.value = id
}

function setCategory(c: CategoryFilter): void {
  category.value = c
  page.value = 1
}

function onFilterChanged(): void {
  page.value = 1
}

function goPage(p: number): void {
  page.value = clampPage(p, totalPages.value)
}

/** 新建工具 */
async function create(patch: Partial<ToolConfig>): Promise<ToolConfig | undefined> {
  const created = await guard(() => toolAdmin.create(patch))
  if (created) {
    await load()
    selectedId.value = created.id
  }
  return created
}

/** 更新工具 */
async function update(id: string, patch: Partial<ToolConfig>): Promise<boolean> {
  const ok = await guard(() => toolAdmin.update(id, patch))
  if (ok !== undefined) await load()
  return ok !== undefined
}

/** 更新工具权限 */
async function updatePermissions(id: string, permissions: ToolConfig['permissions']): Promise<boolean> {
  const ok = await guard(() => toolAdmin.updatePermissions(id, permissions))
  if (ok !== undefined) await load()
  return ok !== undefined
}

/** 删除工具 */
async function remove(id: string): Promise<boolean> {
  const ok = await guard(() => toolAdmin.remove(id))
  if (ok !== undefined) {
    if (selectedId.value === id) selectedId.value = null
    await load()
  }
  return ok !== undefined
}

/** 启用/停用（失败时错误经 error 暴露，返回是否成功） */
async function setEnabled(id: string, enabled: boolean): Promise<boolean> {
  const ok = await guard(() => toolAdmin.setEnabled(id, enabled))
  if (ok !== undefined) await load()
  return ok !== undefined
}

/** 运行测试（受控模拟） */
async function runTest(id: string, input: string): Promise<void> {
  await guard(() => toolAdmin.runTest(id, input))
  await load()
}

/** 查询依赖（引用该工具的技能） */
function getDependencies(id: string): Promise<{ skillId: string; skillName: string }[]> {
  return toolAdmin.getDependencies(id)
}

/** 工具管理台 composable */
export function useToolsAdmin() {
  return {
    all,
    loaded,
    loading,
    error,
    category,
    search,
    typeFilter,
    riskFilter,
    statusFilter,
    selectedId,
    page,
    pageSize,
    categoryCounts,
    overview,
    filtered,
    paged,
    totalPages,
    selected,
    load,
    select,
    setCategory,
    onFilterChanged,
    goPage,
    create,
    update,
    updatePermissions,
    remove,
    setEnabled,
    runTest,
    getDependencies
  }
}
