/**
 * 工具目录（真实工具枚举）
 *
 * 枚举代码里真实存在的工具，供「工具权限」管理台展示与叠加管理元数据。
 * 数据源：
 * - builtinTools（core/tools/builtin.ts）：页面读取类
 * - memoryTools（core/tools/memoryTools.ts）：记忆维护类
 * - browserTools（core/browser/tools.ts）：浏览器动作类
 * 二者是静态定义、始终可枚举。MCP 工具是运行时动态注册（需侧边栏活动连接），
 * 不在此静态目录内；管理台以「真实工具」为准，不注入演示种子。
 *
 * 每个真实工具在此附一份默认管理元数据（分类/风险/图标/协议/是否系统必需）。
 */
import type { ToolCategory, ToolRiskLevel, ToolProtocol } from '../types'
import { builtinTools } from './builtin'
import { memoryTools } from './memoryTools'
import { modelConfigTools } from './modelConfigTools'
import { browserTools, DONE_TOOL } from '../browser/tools'

/** 一个真实工具的目录条目（运行时定义 + 默认管理元数据） */
export interface CatalogEntry {
  /** 工具名（= 运行时 Tool.name，管理元数据关联键） */
  name: string
  description: string
  parameters: Record<string, unknown>
  category: ToolCategory
  riskLevel: ToolRiskLevel
  protocol: ToolProtocol
  icon: string
  /** 系统必需工具（不可停用/删除，如任务终止工具 done） */
  systemRequired: boolean
}

/** 真实工具的默认元数据映射（name → 分类/风险/图标/系统必需） */
interface DefaultMeta {
  category: ToolCategory
  riskLevel: ToolRiskLevel
  icon: string
  systemRequired?: boolean
}

const DEFAULT_META: Record<string, DefaultMeta> = {
  // —— 页面读取类 ——
  read_page: { category: 'page', riskLevel: 'L1', icon: '📄' },
  get_selection: { category: 'page', riskLevel: 'L0', icon: '✂️' },
  extract_content: { category: 'page', riskLevel: 'L1', icon: '📑' },
  // —— 记忆维护类 ——
  update_memory: { category: 'file', riskLevel: 'L2', icon: '🧠' },
  // —— 模型配置类 ——
  list_models: { category: 'api', riskLevel: 'L1', icon: '📋' },
  configure_model: { category: 'api', riskLevel: 'L3', icon: '⚙️' },
  switch_model: { category: 'api', riskLevel: 'L2', icon: '🔀' },
  delete_model: { category: 'api', riskLevel: 'L3', icon: '🗑️' },
  // —— 浏览器控制类 ——
  click: { category: 'browser', riskLevel: 'L2', icon: '🖱️' },
  input_text: { category: 'browser', riskLevel: 'L2', icon: '⌨️' },
  scroll: { category: 'browser', riskLevel: 'L0', icon: '↕️' },
  navigate: { category: 'browser', riskLevel: 'L1', icon: '🧭' },
  go_back: { category: 'browser', riskLevel: 'L0', icon: '↩️' },
  open_tab: { category: 'browser', riskLevel: 'L1', icon: '🗂️' },
  switch_tab: { category: 'browser', riskLevel: 'L0', icon: '🔀' },
  wait: { category: 'browser', riskLevel: 'L0', icon: '⏱️' },
  [DONE_TOOL]: { category: 'browser', riskLevel: 'L0', icon: '✅', systemRequired: true }
}

/** 兜底元数据（catalog 里出现未映射的工具时用） */
const FALLBACK_META: DefaultMeta = { category: 'browser', riskLevel: 'L1', icon: '🔧' }

/**
 * 枚举全部真实工具的目录条目（静态：内置 + 记忆维护 + 浏览器动作）
 *
 * 返回顺序稳定（内置 → 记忆维护 → 浏览器动作），供管理台生成条目与统计。
 */
export function listCatalog(): CatalogEntry[] {
  const all = [...builtinTools, ...memoryTools, ...modelConfigTools, ...browserTools]
  return all.map((t) => {
    const meta = DEFAULT_META[t.name] ?? FALLBACK_META
    return {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      category: meta.category,
      riskLevel: meta.riskLevel,
      protocol: 'internal',
      icon: meta.icon,
      systemRequired: meta.systemRequired ?? false
    }
  })
}

/** 某工具名是否为系统必需（不可停用/删除） */
export function isSystemRequired(name: string): boolean {
  return DEFAULT_META[name]?.systemRequired ?? false
}

/** 某工具名的默认风险等级（未映射的真实工具回退 L1；供运行日志快照用） */
export function catalogRiskOf(name: string): ToolRiskLevel {
  return DEFAULT_META[name]?.riskLevel ?? FALLBACK_META.riskLevel
}

/** 全部真实工具名集合（用于区分「真实工具」与「用户自建工具」） */
export function catalogToolNames(): Set<string> {
  return new Set(listCatalog().map((e) => e.name))
}
