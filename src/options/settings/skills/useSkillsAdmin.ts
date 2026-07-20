/**
 * Skills 管理台状态 composable（模块级单例）
 *
 * 管理技能列表、筛选（分类/搜索/类型/风险/状态/智能体）、分页与选中，
 * 并把增删改/启停/测试等动作委托给 skillService。统计与分类数量全部由列表动态计算。
 */
import { ref, computed } from 'vue'
import type { SkillConfig } from '../../../core/types'
import * as skillService from '../../../core/skills/skillService'
import { syncSkillMemory } from '../../../core/memory/memorySync'
import {
  filterSkills,
  computeCategoryCounts,
  computeOverview,
  computeTotalPages,
  paginate,
  clampPage,
  type CategoryFilter,
  type TypeFilter,
  type RiskFilter,
  type StatusFilter
} from './skillFilter'

// 供组件继续从本模块导入筛选类型（保持既有 import 不变）
export type { CategoryFilter, TypeFilter, RiskFilter, StatusFilter } from './skillFilter'
export { isHighRisk } from './skillFilter'

// ============ 模块级状态 ============

/** 全部技能（内置 + 自定义） */
const all = ref<SkillConfig[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 加载中 */
const loading = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)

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
/** 适用智能体筛选（智能体 id 或 all） */
const agentFilter = ref<string>('all')

/** 当前选中技能 id */
const selectedId = ref<string | null>(null)
/** 当前页（从 1 起） */
const page = ref(1)
/** 每页条数 */
const pageSize = ref(10)

// ============ 计算属性 ============

/** 各分类数量（动态计算，供分类面板；含“全部”） */
const categoryCounts = computed(() => computeCategoryCounts(all.value))

/** 顶部统计卡片数值（全部动态计算，不写死） */
const overview = computed(() => computeOverview(all.value))

/** 应用全部筛选后的技能（未分页） */
const filtered = computed<SkillConfig[]>(() =>
  filterSkills(all.value, {
    category: category.value,
    search: search.value,
    type: typeFilter.value,
    risk: riskFilter.value,
    status: statusFilter.value,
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
    category,
    search,
    typeFilter,
    riskFilter,
    statusFilter,
    agentFilter,
    selectedId,
    page,
    pageSize,
    // 计算
    categoryCounts,
    overview,
    filtered,
    paged,
    totalPages,
    selected,
    // 动作
    load,
    select,
    setCategory,
    onFilterChanged,
    goPage,
    create,
    update,
    remove,
    setEnabled,
    runTest
  }
}


