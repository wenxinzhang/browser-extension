/**
 * 安全策略展示元数据（标签 / 图标 / 配色）
 *
 * 集中定义分类、状态、动作、风险等级的中文标签与配色，供分类面板、状态/优先级标签、
 * 表格、编辑器统一取用，避免各组件散落硬编码。图标取自内联 SVG 图标集。
 */
import type { FunctionalComponent } from 'vue'
import type {
  SecurityPolicyCategory,
  SecurityPolicyStatus,
  SecurityPolicyAction,
  SecurityPolicyScope
} from '../../../core/types'
import {
  LockIcon,
  DatabaseIcon,
  ShieldIcon,
  MessageIcon,
  HistoryIcon
} from '../../../sidepanel/ui/icons'

/** 分类展示项 */
export interface CategoryMeta {
  label: string
  icon: FunctionalComponent<{ size?: number | string }>
  color: string
}

/** 分类元数据（左侧分类面板用） */
export const CATEGORY_META: Record<SecurityPolicyCategory, CategoryMeta> = {
  access_control: { label: '访问控制策略', icon: LockIcon, color: '#2563eb' },
  data_protection: { label: '数据保护策略', icon: DatabaseIcon, color: '#0891b2' },
  content_security: { label: '内容安全策略', icon: ShieldIcon, color: '#7c3aed' },
  session_security: { label: '会话安全策略', icon: MessageIcon, color: '#d97706' },
  behavior_audit: { label: '行为审计策略', icon: HistoryIcon, color: '#16a34a' }
}

/** 左侧分类面板顺序（对照参考图） */
export const CATEGORY_ORDER: SecurityPolicyCategory[] = [
  'access_control',
  'data_protection',
  'content_security',
  'session_security',
  'behavior_audit'
]

/** 状态展示项 */
export interface StatusMeta {
  label: string
  color: string
}

/** 状态元数据（状态标签用） */
export const STATUS_META: Record<SecurityPolicyStatus, StatusMeta> = {
  enabled: { label: '启用中', color: '#16a34a' },
  partially_enabled: { label: '部分启用', color: '#d97706' },
  disabled: { label: '已停用', color: '#dc2626' },
  error: { label: '异常', color: '#dc2626' },
  pending_approval: { label: '待审批', color: '#7c3aed' }
}

/** 状态筛选下拉选项（含"全部"） */
export const STATUS_FILTER_OPTIONS: { value: SecurityPolicyStatus | 'all'; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'enabled', label: '启用中' },
  { value: 'partially_enabled', label: '部分启用' },
  { value: 'disabled', label: '已停用' },
  { value: 'pending_approval', label: '待审批' },
  { value: 'error', label: '异常' }
]

/** 适用范围摘要结果：`text` 为列内可见文本（可能截断），`full` 为完整列表（title 用） */
export interface ScopeSummary {
  text: string
  full: string
}

/**
 * 适用范围摘要（表格「适用范围」列用）
 *
 * 诚实呈现原则：
 * - 全部域为空 → 「全体成员」（未限定 = 对全体生效）；
 * - 可读标签域（角色/部门/用户/域名/目录）直接取名字拼接；
 * - ID 域（工具/技能/MCP/数据源/API 等）无法在此解析出名字，以「N 个工具」式计数呈现；
 * - 多个来源合并后超出 2 项时 `text` 省略为「首项 等 N 项」，`full` 始终为顿号连接的完整列表供 title 展示。
 */
export function scopeSummary(scope: SecurityPolicyScope): ScopeSummary {
  const parts: string[] = []
  // 可读标签域：直接展示名字
  parts.push(...scope.roleIds, ...scope.departmentIds, ...scope.userIds)
  parts.push(...scope.domains, ...scope.directories)
  // ID 域：计数呈现（无法在列内解析名字）
  const counted: [string[], string][] = [
    [scope.toolIds, '工具'],
    [scope.skillIds, '技能'],
    [scope.mcpServerIds, 'MCP'],
    [scope.dataSourceIds, '数据源'],
    [scope.apiIds, 'API'],
    [scope.agentIds, '智能体'],
    [scope.projectIds, '项目']
  ]
  for (const [ids, label] of counted) {
    if (ids.length) parts.push(`${ids.length} 个${label}`)
  }
  if (parts.length === 0) return { text: '全体成员', full: '全体成员' }
  const full = parts.join('、')
  const text = parts.length <= 2 ? full : `${parts[0]} 等 ${parts.length} 项`
  return { text, full }
}

/** 执行动作中文标签 */
export const ACTION_LABEL: Record<SecurityPolicyAction, string> = {
  allow: '直接允许',
  allow_and_log: '允许并记录',
  confirm: '二次确认',
  approve: '人工审批',
  mask: '脱敏后允许',
  readonly: '降级只读',
  rate_limit: '限制频率',
  restrict_scope: '限制范围',
  deny: '阻止执行',
  sandbox: '隔离执行',
  alert: '触发告警',
  terminate_session: '终止会话'
}

/** 优先级标签配色：越靠前（数字越小）越醒目 */
export function priorityColor(priority: number): string {
  if (priority <= 1) return '#dc2626'
  if (priority <= 3) return '#d97706'
  if (priority <= 5) return '#2563eb'
  return '#64748b'
}

/** 十六进制转 rgba（浅底用） */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!m) return hex
  const r = parseInt(m[1], 16)
  const g = parseInt(m[2], 16)
  const b = parseInt(m[3], 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
