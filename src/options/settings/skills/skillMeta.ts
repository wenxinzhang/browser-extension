/**
 * 技能展示元数据
 *
 * 风险/状态/分类/能力类型/智能体的中文标签与配色，供表格、详情、筛选统一取用，避免各处散落。
 */
import type { SkillRiskLevel, SkillStatus, SkillCategory, SkillCapability } from '../../../core/types'

/** 风险等级 → 标签与配色 */
export const RISK_META: Record<SkillRiskLevel, { label: string; color: string; bg: string }> = {
  L0: { label: 'L0', color: '#16a34a', bg: '#e9faf0' },
  L1: { label: 'L1', color: '#65a30d', bg: '#f2f9e7' },
  L2: { label: 'L2', color: '#d97706', bg: '#fef4e6' },
  L3: { label: 'L3', color: '#ea580c', bg: '#fef0e7' },
  L4: { label: 'L4', color: '#dc2626', bg: '#fdeeee' },
  L5: { label: 'L5', color: '#b91c1c', bg: '#fce8e8' }
}

/** 状态 → 标签与配色 */
export const STATUS_META: Record<SkillStatus, { label: string; color: string; bg: string }> = {
  enabled: { label: '已启用', color: '#16a34a', bg: '#e9faf0' },
  disabled: { label: '已停用', color: '#6b7280', bg: '#f1f3f6' },
  error: { label: '异常', color: '#dc2626', bg: '#fdeeee' }
}

/** 分类 → 中文标签 */
export const CATEGORY_LABEL: Record<SkillCategory, string> = {
  query: '查询类',
  generation: '生成类',
  operation: '操作类',
  cli: 'CLI 操作类',
  decision: '规则/决策类',
  workflow: '工作流编排'
}

/** 能力类型 → 中文标签 */
export const CAPABILITY_TYPE_LABEL: Record<SkillCapability['type'], string> = {
  cli: 'CLI',
  api: 'API',
  database: '数据库',
  browser: '浏览器',
  file: '文件',
  mcp: 'MCP',
  workflow: '工作流'
}

/** 智能体 id → 中文标签 */
export const AGENT_LABEL: Record<string, string> = {
  planner: '规划',
  navigator: '执行',
  validator: '校验'
}

/** 智能体标签（未知 id 原样返回） */
export function agentLabel(id: string): string {
  return AGENT_LABEL[id] ?? id
}
