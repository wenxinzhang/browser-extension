/**
 * 运行日志展示元数据（标签 / 图标 / 配色）
 *
 * 集中定义分类、类型标签、级别、状态的中文标签与配色，供分类面板、类型/状态标签、
 * 详情等统一取用，避免各组件散落硬编码。图标取自内联 SVG 图标集。
 */
import type { FunctionalComponent } from 'vue'
import type { LogCategory, LogLevel, LogStatus } from '../../../core/types'
import {
  MessageIcon,
  SparkIcon,
  WrenchIcon,
  AlertTriangleIcon,
  TargetIcon,
  BellIcon,
  ServerIcon,
  CubeIcon,
  ShieldIcon
} from '../../../sidepanel/ui/icons'

/** 一个可展示项的元数据 */
export interface MetaEntry {
  label: string
  icon: FunctionalComponent<{ size?: number | string }>
  /** 语义色（用于标签文字/边框/浅底），取十六进制便于内联 */
  color: string
}

/** 分类元数据（左侧分类面板 + 类型标签共用） */
export const CATEGORY_META: Record<LogCategory, MetaEntry> = {
  conversation: { label: '对话', icon: MessageIcon, color: '#2563eb' },
  model: { label: '模型调用', icon: CubeIcon, color: '#0891b2' },
  skill: { label: '技能调用', icon: SparkIcon, color: '#7c3aed' },
  tool: { label: '工具执行', icon: WrenchIcon, color: '#d97706' },
  mcp: { label: 'MCP Server', icon: ServerIcon, color: '#0d9488' },
  memory: { label: '记忆命中', icon: TargetIcon, color: '#0891b2' },
  security: { label: '安全策略', icon: ShieldIcon, color: '#dc2626' },
  system: { label: '系统事件', icon: BellIcon, color: '#64748b' },
  error: { label: '错误', icon: AlertTriangleIcon, color: '#dc2626' }
}

/** 左侧「日志分类」面板顺序（对照参考图） */
export const CATEGORY_ORDER: LogCategory[] = [
  'conversation',
  'skill',
  'tool',
  'error',
  'memory',
  'system',
  'model',
  'mcp'
]

/** 级别中文标签 */
export const LEVEL_LABEL: Record<LogLevel, string> = {
  debug: '调试',
  info: '信息',
  warn: '警告',
  error: '错误',
  fatal: '致命'
}

/** 状态元数据（文字 + 语义色） */
export const STATUS_META: Record<LogStatus, { label: string; color: string }> = {
  running: { label: '执行中', color: '#2563eb' },
  success: { label: '成功', color: '#16a34a' },
  failed: { label: '失败', color: '#dc2626' },
  pending_approval: { label: '待审批', color: '#d97706' },
  rejected: { label: '已拒绝', color: '#dc2626' },
  cancelled: { label: '已取消', color: '#64748b' },
  timeout: { label: '超时', color: '#d97706' }
}

/** 取分类标签（兜底原值） */
export function categoryLabel(c: LogCategory): string {
  return CATEGORY_META[c]?.label ?? c
}

/** 取状态元数据（兜底） */
export function statusMeta(s: LogStatus): { label: string; color: string } {
  return STATUS_META[s] ?? { label: s, color: '#64748b' }
}

/** #RRGGBB + alpha → rgba() 字符串（供标签浅底/边框派生；解析失败返回原值） */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!m) return hex
  const r = parseInt(m[1], 16)
  const g = parseInt(m[2], 16)
  const b = parseInt(m[3], 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 格式化耗时：毫秒 → 人类可读（如 2.45s / 320ms / 1m3s） */
export function formatDuration(ms: number | undefined): string {
  if (ms == null) return '-'
  if (ms < 1000) return `${Math.round(ms)}ms`
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(2)}s`
  // 先把总秒数四舍五入为整数再拆分，避免 s%60 单独 round 出现 1m60s 这类进位越界
  const totalSec = Math.round(s)
  return `${Math.floor(totalSec / 60)}m${totalSec % 60}s`
}
