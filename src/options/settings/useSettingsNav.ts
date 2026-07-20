/**
 * 设置页导航状态 composable
 *
 * 当前选中的设置分区跟随 URL query（?tab=xxx）驱动：
 * 刷新、前进/后退都能保持选中，符合"导航状态随 URL"的要求。
 * 模块级单例：整个 options 页共享同一份导航态。
 */
import { ref } from 'vue'

/** 设置分区标识 */
export type SettingsTab =
  | 'basic' // 基础设置
  | 'models' // 模型设置
  | 'skills' // Skills 管理
  | 'memory' // 记忆中心
  | 'tools' // 工具权限
  | 'logs' // 运行日志
  | 'security' // 安全策略
  | 'mcp' // MCP Server
  | 'backup' // 备份与同步
  | 'import-export' // 导入/导出设置
  | 'help' // 帮助与反馈

/** 合法分区集合（用于校验 URL 传入值） */
const VALID_TABS: readonly SettingsTab[] = [
  'basic',
  'models',
  'skills',
  'memory',
  'tools',
  'logs',
  'security',
  'mcp',
  'backup',
  'import-export',
  'help'
]

/** 默认分区（设计图默认停在模型设置） */
const DEFAULT_TAB: SettingsTab = 'models'

/** 从当前 URL 读取 tab，非法或缺省时回退默认 */
function readTabFromUrl(): SettingsTab {
  const raw = new URLSearchParams(window.location.search).get('tab')
  return VALID_TABS.includes(raw as SettingsTab) ? (raw as SettingsTab) : DEFAULT_TAB
}

/** 当前选中分区（响应式） */
const activeTab = ref<SettingsTab>(readTabFromUrl())

/**
 * 切换分区，并把状态写进 URL query（用 pushState，支持后退）
 * @param tab 目标分区
 */
function setTab(tab: SettingsTab): void {
  if (tab === activeTab.value) return
  activeTab.value = tab
  const url = new URL(window.location.href)
  url.searchParams.set('tab', tab)
  window.history.pushState({ tab }, '', url)
}

/** 浏览器前进/后退时同步选中态 */
function onPopState(): void {
  activeTab.value = readTabFromUrl()
}

/** 是否已注册 popstate 监听（避免重复绑定） */
let listening = false

/** 设置页导航 composable */
export function useSettingsNav() {
  if (!listening) {
    window.addEventListener('popstate', onPopState)
    listening = true
  }
  return { activeTab, setTab }
}
