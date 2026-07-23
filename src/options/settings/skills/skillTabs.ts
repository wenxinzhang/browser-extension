/**
 * Skills 主页页签定义（已安装 / 技能市场 / 内置技能 / 导入记录）
 *
 * 抽为独立模块，供 SkillTabs 组件与上层状态共享，避免组件间循环依赖。
 */

/** 页签标识 */
export type SkillTabKey = 'installed' | 'market' | 'builtin' | 'imports'

/** 页签元信息 */
export interface SkillTabMeta {
  key: SkillTabKey
  label: string
}

/** 页签顺序与标签（默认「已安装」） */
export const SKILL_TABS: readonly SkillTabMeta[] = [
  { key: 'installed', label: '已安装' },
  { key: 'market', label: '技能市场' },
  { key: 'builtin', label: '内置技能' },
  { key: 'imports', label: '导入记录' }
]

/** 各页签数量（imports/market 可选，未接入时不显示徽标） */
export type SkillTabCounts = Partial<Record<SkillTabKey, number>>
