/**
 * 安全策略页状态 composable（模块级单例）
 *
 * 一次性载入全量策略到内存，筛选/分页/分类计数全部在客户端由 computed 动态计算
 * （与 useRunLogs / useSkillsAdmin 同构）。增删改启停走 policyRuleService，变更后刷新。
 * 监听 SECURITY_POLICY_UPDATED 消息，跨页面即时刷新。
 */
import { ref, computed } from 'vue'
import type {
  SecurityPolicyRule,
  SecurityPolicyCategory,
  SecurityPolicyStatus
} from '../../../core/types'
import * as policyService from '../../../core/security/policyRuleService'
import {
  filterPolicies,
  computeCategoryCounts,
  computeTotalPages,
  clampPage,
  paginate,
  type PolicyStats
} from './policyFilter'

// ============ 模块级状态 ============

/** 全量策略（按优先级升序） */
const all = ref<SecurityPolicyRule[]>([])
/** 是否已加载 */
const loaded = ref(false)
/** 加载中 */
const loading = ref(false)
/** 最近一次错误 */
const error = ref<string | null>(null)
/** 统计卡数据 */
const stats = ref<PolicyStats>({ enabledCount: 0, blockedToday: 0, securityScore: 0, protectedResourceCount: 0 })

/** 当前分类 */
const category = ref<SecurityPolicyCategory>('access_control')
/** 状态筛选 */
const status = ref<SecurityPolicyStatus | 'all'>('all')
/** 搜索关键词 */
const keyword = ref('')
/** 当前页 */
const page = ref(1)
/** 每页条数 */
const pageSize = ref(10)

/** 运行时更新消息监听句柄 */
let msgListener: ((msg: { type?: string }) => void) | null = null

// ============ 计算属性 ============

/** 各分类计数（不受状态/关键词影响，反映真实分类分布） */
const categoryCounts = computed(() => computeCategoryCounts(all.value))

/** 应用全部筛选后的策略（未分页） */
const filtered = computed(() =>
  filterPolicies(all.value, { category: category.value, status: status.value, keyword: keyword.value })
)

/** 总页数（至少 1 页） */
const totalPages = computed(() => computeTotalPages(filtered.value.length, pageSize.value))

/** 当前页数据 */
const paged = computed(() => paginate(filtered.value, page.value, pageSize.value))

// ============ 动作 ============

/** 载入全量策略 + 统计 */
async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const [policies, s] = await Promise.all([policyService.listPolicies(), policyService.getStats()])
    all.value = policies
    stats.value = s
  } catch (e) {
    error.value = (e as Error)?.message ?? '加载安全策略失败'
  }
  loaded.value = true
  loading.value = false
  subscribe()
}

/** 刷新（重新载入） */
async function refresh(): Promise<void> {
  const [policies, s] = await Promise.all([policyService.listPolicies(), policyService.getStats()])
  all.value = policies
  stats.value = s
  // 当前页可能超界，钳回
  page.value = clampPage(page.value, totalPages.value)
}

/** 订阅运行时策略更新消息（跨页面/SW 通知即时刷新） */
function subscribe(): void {
  if (msgListener) return
  try {
    msgListener = (msg) => {
      if (msg?.type === 'SECURITY_POLICY_UPDATED') void refresh()
    }
    chrome.runtime?.onMessage?.addListener(msgListener)
  } catch {
    // 无 runtime（测试环境）时静默
  }
}

/** 卸载时取消订阅 */
function dispose(): void {
  if (msgListener) {
    try {
      chrome.runtime?.onMessage?.removeListener(msgListener)
    } catch {
      // 静默
    }
    msgListener = null
  }
}

/** 切换分类（回第 1 页） */
function setCategory(c: SecurityPolicyCategory): void {
  category.value = c
  page.value = 1
}

/** 设置状态筛选（回第 1 页） */
function setStatus(s: SecurityPolicyStatus | 'all'): void {
  status.value = s
  page.value = 1
}

/** 设置关键词（回第 1 页） */
function setKeyword(k: string): void {
  keyword.value = k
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

/** 安全策略页 composable */
export function useSecurityPolicies() {
  return {
    // 状态
    all,
    loaded,
    loading,
    error,
    stats,
    category,
    status,
    keyword,
    page,
    pageSize,
    // 计算
    categoryCounts,
    filtered,
    totalPages,
    paged,
    // 动作
    load,
    refresh,
    dispose,
    setCategory,
    setStatus,
    setKeyword,
    goPage,
    setPageSize
  }
}
