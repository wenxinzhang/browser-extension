/**
 * MCP 工具适配
 *
 * 把远程 MCP 工具适配成统一 Tool 接口并注册进工具中心。工具名加命名空间前缀
 * （mcp__<server>__<tool>）避免与内置/其他 server 冲突；execute 转 tools/call。
 */
import type { Tool, ToolResult, McpServerConfig, JSONSchema } from '../types'
import { McpClient, type McpToolInfo } from './client'
import { registerTools, unregisterByPrefix } from '../tools/registry'
import { startTimer } from '../log/runLogger'

/** 命名空间前缀分隔与格式 */
const NS_SEP = '__'

/**
 * 把 server 名归一化为可用于工具名的标识（仅保留字母数字下划线）
 * @param name server 名称
 * @param id server ID（回退用）
 */
function sanitizeNs(name: string, id: string): string {
  const base = (name || id).toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_')
  return base.replace(/^_|_$/g, '') || id.slice(0, 8)
}

/**
 * 计算某 server 的工具名前缀
 * @param config server 配置
 */
export function toolPrefix(config: McpServerConfig): string {
  return `mcp${NS_SEP}${sanitizeNs(config.name, config.id)}${NS_SEP}`
}

/**
 * 把一个远程工具适配为 Tool
 * @param info 远程工具信息
 * @param client MCP 客户端
 * @param prefix 命名空间前缀
 */
function adaptTool(info: McpToolInfo, client: McpClient, prefix: string, server: McpServerConfig): Tool {
  const emptySchema: JSONSchema = { type: 'object', properties: {} }
  return {
    name: `${prefix}${info.name}`,
    description: info.description || `远程工具 ${info.name}`,
    parameters: (info.inputSchema as JSONSchema) ?? emptySchema,
    async execute(args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult> {
      // MCP 调用埋点（fire-and-forget，不影响返回值/控制流）
      const done = startTimer({
        category: 'mcp',
        module: 'MCP Server',
        mcpServerId: server.id,
        toolId: `${prefix}${info.name}`,
        summary: `MCP ${server.name} · ${info.name}`,
        inputSummary: JSON.stringify(args ?? {}),
        metadata: { server: server.name }
      })
      try {
        // 用远程原始名调用（去掉本地命名空间前缀）
        const text = await client.callTool(info.name, args, signal)
        done({ status: 'success', outputSummary: text })
        return { content: text }
      } catch (e) {
        const msg = (e as Error)?.message ?? '未知错误'
        done({ status: 'failed', errorMessage: msg })
        return { content: `MCP 工具执行失败：${msg}`, isError: true }
      }
    }
  }
}

/**
 * 把某 server 的全部远程工具适配并注册进工具中心
 * @param config server 配置
 * @param client 已握手的 MCP 客户端
 * @param infos tools/list 结果
 * @returns 注册的工具数量
 */
export function registerMcpTools(config: McpServerConfig, client: McpClient, infos: McpToolInfo[]): number {
  const prefix = toolPrefix(config)
  // 先清理该 server 旧工具，避免重复连接后残留
  unregisterByPrefix(prefix)
  const tools = infos.map((info) => adaptTool(info, client, prefix, config))
  registerTools(tools)
  return tools.length
}

/**
 * 注销某 server 的全部工具（断开连接时调用）
 * @param config server 配置
 */
export function unregisterMcpTools(config: McpServerConfig): void {
  unregisterByPrefix(toolPrefix(config))
}
