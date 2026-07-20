/**
 * 工具展示元数据
 *
 * 风险/状态/分类的中文标签与配色/图标，供表格、详情、筛选、分类面板统一取用。
 * 风险与状态配色对齐 skillMeta，保证设置页视觉一致。
 */
import type { Component } from 'vue'
import type { ToolRiskLevel, ToolStatus, ToolCategory } from '../../../core/types'
import {
  SlashIcon,
  LinkIcon,
  DatabaseIcon,
  FolderIcon,
  FileIcon,
  GridIcon,
  ServerIcon
} from '../../../sidepanel/ui/icons'

/** 风险等级 → 标签与配色（对齐 skillMeta.RISK_META） */
export const RISK_META: Record<ToolRiskLevel, { label: string; color: string; bg: string }> = {
  L0: { label: 'L0', color: '#16a34a', bg: '#e9faf0' },
  L1: { label: 'L1', color: '#65a30d', bg: '#f2f9e7' },
  L2: { label: 'L2', color: '#d97706', bg: '#fef4e6' },
  L3: { label: 'L3', color: '#ea580c', bg: '#fef0e7' },
  L4: { label: 'L4', color: '#dc2626', bg: '#fdeeee' },
  L5: { label: 'L5', color: '#b91c1c', bg: '#fce8e8' }
}

/** 状态 → 标签与配色 */
export const STATUS_META: Record<ToolStatus, { label: string; color: string; bg: string }> = {
  enabled: { label: '已启用', color: '#16a34a', bg: '#e9faf0' },
  disabled: { label: '已停用', color: '#6b7280', bg: '#f1f3f6' },
  error: { label: '异常', color: '#dc2626', bg: '#fdeeee' },
  pending_approval: { label: '待审批', color: '#d97706', bg: '#fef4e6' }
}

/**
 * 分类 → 中文标签 + 图标 + 徽章配色
 *
 * 配色统一取「冷色系」（蓝/青/紫/靛/品红/石板灰），与风险徽章的「暖色系」
 * （绿/橙/红）在语义上区隔，避免类型徽章被误读为风险等级。cli/api 取蓝色系对齐设计稿。
 */
export const CATEGORY_META: Record<
  ToolCategory,
  { label: string; icon: Component; color: string; bg: string }
> = {
  cli: { label: 'CLI 工具', icon: SlashIcon, color: '#2563eb', bg: '#eaf1fe' },
  api: { label: 'API 接口', icon: LinkIcon, color: '#0284c7', bg: '#e3f2fc' },
  database: { label: '数据库', icon: DatabaseIcon, color: '#7c3aed', bg: '#f2ecfe' },
  file: { label: '文件系统', icon: FolderIcon, color: '#0d9488', bg: '#e2f5f3' },
  page: { label: '页面操作', icon: FileIcon, color: '#4f46e5', bg: '#ececfd' },
  browser: { label: '浏览器控制', icon: GridIcon, color: '#a21caf', bg: '#fbeafd' },
  external: { label: '外部服务', icon: ServerIcon, color: '#475569', bg: '#eef1f5' }
}

/** 分类顺序（分类面板与筛选下拉统一用） */
export const CATEGORY_ORDER: ToolCategory[] = [
  'cli',
  'api',
  'database',
  'file',
  'page',
  'browser',
  'external'
]

/** 风险等级顺序（筛选下拉用） */
export const RISK_ORDER: ToolRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

/** 分类中文标签（未知原样返回 key） */
export function categoryLabel(c: ToolCategory): string {
  return CATEGORY_META[c]?.label ?? c
}
