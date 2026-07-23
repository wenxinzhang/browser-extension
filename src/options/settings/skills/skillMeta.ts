/**
 * 技能展示元数据
 *
 * 风险/状态/分类/能力类型/智能体的中文标签与配色，供表格、详情、筛选统一取用，避免各处散落。
 */
import type {
  SkillRiskLevel,
  SkillStatus,
  SkillCategory,
  SkillCapability,
  SkillSource
} from '../../../core/types'

/** 风险等级 → 标签、简述与配色（desc 供详情头部风险 chip 展示，如「L3 写入修改」） */
export const RISK_META: Record<SkillRiskLevel, { label: string; desc: string; color: string; bg: string }> = {
  L0: { label: 'L0', desc: '只读', color: '#16a34a', bg: '#e9faf0' },
  L1: { label: 'L1', desc: '低风险', color: '#65a30d', bg: '#f2f9e7' },
  L2: { label: 'L2', desc: '需确认', color: '#d97706', bg: '#fef4e6' },
  L3: { label: 'L3', desc: '写入修改', color: '#ea580c', bg: '#fef0e7' },
  L4: { label: 'L4', desc: '高危操作', color: '#dc2626', bg: '#fdeeee' },
  L5: { label: 'L5', desc: '极高危', color: '#b91c1c', bg: '#fce8e8' }
}

/** 状态 → 标签与配色 */
export const STATUS_META: Record<SkillStatus, { label: string; color: string; bg: string }> = {
  enabled: { label: '已启用', color: '#16a34a', bg: '#e9faf0' },
  disabled: { label: '已停用', color: '#6b7280', bg: '#f1f3f6' },
  error: { label: '异常', color: '#dc2626', bg: '#fdeeee' }
}

/**
 * 来源 → 徽章标签与配色（供表格/卡片「来源」列）。
 * installed/imported 归「自定义」（用户本地技能），hub 为「市场」，builtin 为「内置」。
 */
export const SOURCE_META: Record<SkillSource, { label: string; color: string; bg: string }> = {
  installed: { label: '自定义', color: '#246bfd', bg: '#eaf1ff' },
  imported: { label: '自定义', color: '#246bfd', bg: '#eaf1ff' },
  hub: { label: '市场', color: '#ea580c', bg: '#fef0e7' },
  builtin: { label: '内置', color: '#6b7280', bg: '#f1f3f6' }
}

/**
 * 取技能的来源徽章元信息：内置技能恒为「内置」，其余按 source（缺省视为 installed）。
 * @param builtin 是否内置
 * @param source 文件包来源
 */
export function sourceMeta(builtin: boolean, source?: SkillSource): {
  label: string
  color: string
  bg: string
} {
  if (builtin) return SOURCE_META.builtin
  return SOURCE_META[source ?? 'installed']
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
