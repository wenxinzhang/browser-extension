/**
 * Skills 管理台状态 composable（模块级单例）
 *
 * 管理技能列表、筛选（分类/搜索/类型/风险/状态/智能体）、分页与选中，
 * 并把增删改/启停/测试等动作委托给 skillService。统计与分类数量全部由列表动态计算。
 */
import { ref, computed } from 'vue'
import type { SkillConfig, SkillPackage } from '../../../core/types'
import * as skillService from '../../../core/skills/skillService'
import { syncSkillMemory } from '../../../core/memory/memorySync'
import {
  filterSkills,
  filterByTab,
  computeCategoryCounts,
  computeOverview,
  computeTabCounts,
  computeTotalPages,
  paginate,
  clampPage,
  type CategoryFilter,
  type TypeFilter,
  type RiskFilter,
  type StatusFilter,
  type SourceFilter,
  type TabKey
} from './skillFilter'

// 供组件继续从本模块导入筛选类型（保持既有 import 不变）
export type { CategoryFilter, TypeFilter, RiskFilter, StatusFilter, SourceFilter } from './skillFilter'
export { isHighRisk } from './skillFilter'

/** 列表视图模式：条目（表格）/ 卡片（网格） */
export type ViewMode = 'list' | 'card'

// ============ 模块级状态 ============

/** 全部技能（内置 + 自定义） */
const all = ref<SkillConfig[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 加载中 */
const loading = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)

/** 当前来源页签（顶层分区：已安装/内置/市场/导入记录），默认已安装 */
const activeTab = ref<TabKey>('installed')
/** 当前分类筛选 */
const category = ref<CategoryFilter>('all')
/** 搜索关键词（已防抖，由组件写入） */
const search = ref('')
/** 能力类型筛选 */
const typeFilter = ref<TypeFilter>('all')
/** 风险筛选 */
const riskFilter = ref<RiskFilter>('all')
/** 状态筛选 */
const statusFilter = ref<StatusFilter>('all')
/** 来源筛选（自定义/内置/市场 或 all） */
const sourceFilter = ref<SourceFilter>('all')
/** 适用智能体筛选（智能体 id 或 all） */
const agentFilter = ref<string>('all')
/** 列表视图模式（条目/卡片），默认条目 */
const viewMode = ref<ViewMode>('list')

/** 当前选中技能 id */
const selectedId = ref<string | null>(null)
/** 当前页（从 1 起） */
const page = ref(1)
/** 每页条数 */
const pageSize = ref(10)

// ============ 计算属性 ============

/** 各页签数量（供页签徽标，从全量算，不受当前页签影响） */
const tabCounts = computed(() => computeTabCounts(all.value))

/**
 * 基集：当前来源页签下的技能，其它筛选/分类计数在此之上叠加。
 *
 * 新设计（对齐原型）请回顶部页签「已安装 / 内置技能」，故 base 按 activeTab 分区：
 * installed=非内置自定义技能，builtin=内置技能。切页签经 setTab 已重置下层筛选。
 */
const base = computed<SkillConfig[]>(() => filterByTab(all.value, activeTab.value))

/** 各分类数量（动态计算，供分类下拉；含“全部”；基于当前页签基集计算） */
const categoryCounts = computed(() => computeCategoryCounts(base.value))

/**
 * 顶部统计卡片数值（全部/已启用/待更新）。
 * 统计卡是全局概览，跨页签统计，故基于全量 all 而非当前页签基集。
 */
const overview = computed(() => computeOverview(all.value))

/** 应用全部筛选后的技能（未分页；在当前页签基集上叠加各项筛选） */
const filtered = computed<SkillConfig[]>(() =>
  filterSkills(base.value, {
    category: category.value,
    search: search.value,
    type: typeFilter.value,
    risk: riskFilter.value,
    status: statusFilter.value,
    source: sourceFilter.value,
    agent: agentFilter.value
  })
)

/** 总页数（至少 1 页） */
const totalPages = computed(() => computeTotalPages(filtered.value.length, pageSize.value))

/** 当前页数据 */
const paged = computed<SkillConfig[]>(() => paginate(filtered.value, page.value, pageSize.value))

/** 当前选中的技能对象 */
const selected = computed<SkillConfig | null>(
  () => all.value.find((s) => s.id === selectedId.value) ?? null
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

/** 加载全部技能 */
async function load(): Promise<void> {
  loading.value = true
  const ok = await guard(async () => {
    all.value = await skillService.list()
    // 若当前选中项已不存在，回退选中首条
    if (selectedId.value && !all.value.some((s) => s.id === selectedId.value)) {
      selectedId.value = null
    }
    return true
  })
  loaded.value = true
  loading.value = false
  // 仅在本次加载成功时同步到 skill-memory.md（供模型上下文）——失败时 all 为空/陈旧，
  // 若照常同步会把记忆文件覆盖成"当前无技能"并注入模型，故跳过。同步失败不阻断管理台。
  if (ok) void syncSkillMemory(all.value).catch((e) => console.warn('[AG] 同步技能记忆失败', e))
}

/** 选中一个技能 */
function select(id: string | null): void {
  selectedId.value = id
}

/**
 * 切换来源页签：重置全部筛选（分类/搜索/类型/风险/状态/智能体）、页码与选中项。
 * 页签是顶层分区，上个页签的筛选与选中在新页签多半无意义，残留会造成「空视图」困惑
 * 与详情面板展示跨页签的旧选中项，故一并清空。
 */
function setTab(t: TabKey): void {
  activeTab.value = t
  category.value = 'all'
  search.value = ''
  typeFilter.value = 'all'
  riskFilter.value = 'all'
  statusFilter.value = 'all'
  sourceFilter.value = 'all'
  agentFilter.value = 'all'
  page.value = 1
  selectedId.value = null
}

/** 切换分类（回到第 1 页） */
function setCategory(c: CategoryFilter): void {
  category.value = c
  page.value = 1
}

/** 重置筛选并回到第 1 页（供任一筛选变更调用） */
function onFilterChanged(): void {
  page.value = 1
}

/** 跳转页码（夹在合法范围内） */
function goPage(p: number): void {
  page.value = clampPage(p, totalPages.value)
}

/**
 * 导入一个技能文件包（ZIP / HUB 共用）：整包校验（含 code 全局唯一）→ 落库 → reload。
 * 复用 skillService.savePackage，与编辑抽屉整包保存同一写入路径。
 * @param pkg 待导入的完整文件包
 * @returns 编译后的运行时配置；失败返回 undefined（错误写入 error）
 */
async function importPackage(pkg: SkillPackage): Promise<SkillConfig | undefined> {
  const saved = await guard(() => skillService.savePackage(pkg, { isNew: true }))
  if (saved) {
    await load()
    selectedId.value = saved.id
  }
  return saved
}

/** 新建技能 */
async function create(patch: Partial<SkillConfig>): Promise<SkillConfig | undefined> {
  const created = await guard(() => skillService.create(patch))
  if (created) {
    await load()
    selectedId.value = created.id
  }
  return created
}

/** 更新技能 */
async function update(id: string, patch: Partial<SkillConfig>): Promise<void> {
  const ok = await guard(() => skillService.update(id, patch))
  if (ok !== undefined) await load()
}

/** 删除技能 */
async function remove(id: string): Promise<void> {
  await guard(() => skillService.remove(id))
  if (selectedId.value === id) selectedId.value = null
  await load()
}

/** 启用/停用 */
async function setEnabled(id: string, enabled: boolean): Promise<void> {
  const ok = await guard(() => skillService.setEnabled(id, enabled))
  if (ok !== undefined) await load()
}

/** 运行测试（受控模拟） */
async function runTest(id: string, input: string): Promise<void> {
  await guard(() => skillService.runTest(id, input))
  await load()
}

/** Skills 管理台 composable */
export function useSkillsAdmin() {
  return {
    // 状态
    all,
    loaded,
    loading,
    error,
    activeTab,
    category,
    search,
    typeFilter,
    riskFilter,
    statusFilter,
    sourceFilter,
    agentFilter,
    viewMode,
    selectedId,
    page,
    pageSize,
    // 计算
    tabCounts,
    categoryCounts,
    overview,
    filtered,
    paged,
    totalPages,
    selected,
    // 动作
    load,
    select,
    setTab,
    setCategory,
    onFilterChanged,
    goPage,
    create,
    importPackage,
    update,
    remove,
    setEnabled,
    runTest
  }
}


