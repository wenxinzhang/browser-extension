/**
 * 工具注册中心
 *
 * 内置工具、技能编译产物、MCP 远程工具统一注册于此，Agent Loop 只面向 Tool 接口。
 * 提供注册/查找/枚举，以及向模型输出的 ToolDef 列表。命名冲突时后注册者覆盖并告警。
 */
import type { Tool } from '../types'
import type { ToolDef } from '../llm'

/** 名称 → Tool 的注册表 */
const registry = new Map<string, Tool>()

/**
 * 注册一个工具（同名覆盖）
 * @param tool 工具实例
 */
export function registerTool(tool: Tool): void {
  registry.set(tool.name, tool)
}

/**
 * 批量注册工具
 * @param tools 工具列表
 */
export function registerTools(tools: Tool[]): void {
  for (const t of tools) registerTool(t)
}

/**
 * 移除指定名称的工具
 * @param name 工具名
 */
export function unregisterTool(name: string): void {
  registry.delete(name)
}

/**
 * 按前缀批量移除工具（用于 MCP server 断开时清理其命名空间下的工具）
 * @param prefix 名称前缀
 */
export function unregisterByPrefix(prefix: string): void {
  for (const name of registry.keys()) {
    if (name.startsWith(prefix)) registry.delete(name)
  }
}

/**
 * 查找工具
 * @param name 工具名
 */
export function getTool(name: string): Tool | undefined {
  return registry.get(name)
}

/** 列出所有已注册工具 */
export function listTools(): Tool[] {
  return [...registry.values()]
}

/** 是否已注册任何工具 */
export function hasTools(): boolean {
  return registry.size > 0
}

/** 导出供模型 function calling 的工具定义列表 */
export function toToolDefs(): ToolDef[] {
  return listTools().map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters
  }))
}

/** 清空注册表（测试或重置用） */
export function clearTools(): void {
  registry.clear()
}
