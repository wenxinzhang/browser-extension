/**
 * 适用范围下拉选项：从现有 store 读取真实的工具 / Skill / MCP Server。
 *
 * 只提供有真实数据源的域；角色/部门/用户/IP/API 等无 RBAC 基础设施，编辑器中作为
 * 自由文本标签录入（配置态），不在此提供枚举。
 */
import { getTools, getSkills, getMcpServers } from '../../../../core/store/settings'

/** 一个可选项 */
export interface ScopeOption {
  id: string
  name: string
}

/** 适用范围可选项集合 */
export interface ScopeOptions {
  tools: ScopeOption[]
  skills: ScopeOption[]
  mcpServers: ScopeOption[]
}

/** 载入真实工具/Skill/MCP 作为适用范围选项（失败降级为空列表，不阻断编辑） */
export async function loadScopeOptions(): Promise<ScopeOptions> {
  const [tools, skills, mcp] = await Promise.all([
    getTools().catch(() => []),
    getSkills().catch(() => []),
    getMcpServers().catch(() => [])
  ])
  return {
    tools: tools.map((t) => ({ id: t.id, name: t.name })),
    skills: skills.map((s) => ({ id: s.id, name: s.name })),
    mcpServers: mcp.map((m) => ({ id: m.id, name: m.name }))
  }
}
