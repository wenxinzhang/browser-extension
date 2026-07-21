/**
 * 车道工具子集化
 *
 * 按路由车道从完整工具定义中筛选允许下发给模型的子集：
 * - chat：基础工具 + 记忆 + 模型配置工具（排除 web_search、排除 MCP 知识工具）
 * - knowledge：仅 MCP 工具 + 记忆
 * - web：基础工具 + 记忆 + web_search（排除 MCP、排除模型配置工具）
 * - agent：不经聊天循环，防御性按 chat 处理
 * 模型配置工具（list/configure/switch/delete_model）只在 chat 车道下发，检索车道不暴露。
 * 纯函数，便于单测。
 */
import type { ToolDef } from '../llm'
import type { Route } from './types'

/** 网页检索工具名 */
const WEB_SEARCH = 'web_search'
/** 记忆维护工具名 */
const MEMORY = 'update_memory'
/** MCP 工具名前缀 */
const MCP_PREFIX = 'mcp__'
/** 模型配置类工具名（仅 chat 车道下发；检索车道不该冒出配置工具） */
const CONFIG_TOOLS: ReadonlySet<string> = new Set(['list_models', 'configure_model', 'switch_model', 'delete_model'])

/** 是否 MCP 工具 */
function isMcp(name: string): boolean {
  return name.startsWith(MCP_PREFIX)
}

/** 是否模型配置类工具 */
function isConfig(name: string): boolean {
  return CONFIG_TOOLS.has(name)
}

/**
 * 按车道筛选工具定义
 * @param route 目标车道
 * @param defs 完整工具定义列表（已过 toolGate 停用过滤）
 */
export function filterToolsByRoute(route: Route, defs: ToolDef[]): ToolDef[] {
  switch (route) {
    case 'knowledge':
      // 仅知识库检索（MCP）+ 记忆
      return defs.filter((d) => isMcp(d.name) || d.name === MEMORY)
    case 'web':
      // 基础 + 记忆 + web_search，排除 MCP 与模型配置工具
      return defs.filter((d) => !isMcp(d.name) && !isConfig(d.name))
    case 'chat':
    case 'agent':
    default:
      // 基础 + 记忆 + 模型配置工具，排除 web_search 与 MCP
      return defs.filter((d) => d.name !== WEB_SEARCH && !isMcp(d.name))
  }
}
