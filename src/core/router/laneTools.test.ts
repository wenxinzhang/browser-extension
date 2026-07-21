/**
 * 车道工具子集化单测
 *
 * 覆盖四车道对 web_search / MCP / 记忆 / 基础工具的取舍。
 */
import { describe, it, expect } from 'vitest'
import type { ToolDef } from '../llm'
import { filterToolsByRoute } from './laneTools'

const defs: ToolDef[] = [
  { name: 'read_page', description: '', parameters: {} },
  { name: 'get_selection', description: '', parameters: {} },
  { name: 'update_memory', description: '', parameters: {} },
  { name: 'web_search', description: '', parameters: {} },
  { name: 'configure_model', description: '', parameters: {} },
  { name: 'switch_model', description: '', parameters: {} },
  { name: 'mcp__agentpm__get_knowledge', description: '', parameters: {} }
]

const names = (route: Parameters<typeof filterToolsByRoute>[0]): string[] =>
  filterToolsByRoute(route, defs).map((d) => d.name)

describe('filterToolsByRoute', () => {
  it('chat：基础+记忆+模型配置工具，排除 web_search 与 MCP', () => {
    expect(names('chat').sort()).toEqual([
      'configure_model',
      'get_selection',
      'read_page',
      'switch_model',
      'update_memory'
    ])
  })

  it('knowledge：仅 MCP + 记忆（不含模型配置工具）', () => {
    expect(names('knowledge').sort()).toEqual(['mcp__agentpm__get_knowledge', 'update_memory'])
  })

  it('web：基础+记忆+web_search，排除 MCP 与模型配置工具', () => {
    expect(names('web').sort()).toEqual([
      'get_selection',
      'read_page',
      'update_memory',
      'web_search'
    ])
  })

  it('agent：按 chat 处理（防御性，含模型配置工具但 executor 实际不经此）', () => {
    expect(names('agent').sort()).toEqual([
      'configure_model',
      'get_selection',
      'read_page',
      'switch_model',
      'update_memory'
    ])
  })
})
