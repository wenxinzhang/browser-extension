/**
 * 车道工具子集化
 *
 * 按路由车道从完整工具定义中筛选允许下发给模型的子集：
 * - chat：基础工具 + 记忆（排除 web_search、排除 MCP 知识工具）
 * - knowledge：仅 MCP 工具 + 记忆
 * - web：基础工具 + 记忆 + web_search（排除 MCP）
 * - agent：不经聊天循环，防御性按 chat 处理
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

/** 是否 MCP 工具 */
function isMcp(name: string): boolean {
  return name.startsWith(MCP_PREFIX)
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
      // 基础 + 记忆 + web_search，排除 MCP
      return defs.filter((d) => !isMcp(d.name))
    case 'chat':
    case 'agent':
    default:
      // 基础 + 记忆，排除 web_search 与 MCP
      return defs.filter((d) => d.name !== WEB_SEARCH && !isMcp(d.name))
  }
}
