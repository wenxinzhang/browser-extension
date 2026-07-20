/**
 * 安全策略展示元数据单测（securityMeta.ts）
 * 聚焦 scopeSummary 的诚实分档：空域→全体成员、可读域拼接、ID 域计数、>2 项截断。
 */
import { describe, it, expect } from 'vitest'
import { scopeSummary } from '../src/options/settings/security/securityMeta'
import type { SecurityPolicyScope } from '../src/core/types'

/** 构造一个全空 scope，再按需覆盖单个域 */
function scope(partial: Partial<SecurityPolicyScope> = {}): SecurityPolicyScope {
  return {
    userIds: [],
    roleIds: [],
    departmentIds: [],
    projectIds: [],
    agentIds: [],
    skillIds: [],
    toolIds: [],
    mcpServerIds: [],
    dataSourceIds: [],
    directories: [],
    domains: [],
    apiIds: [],
    ...partial
  }
}

describe('scopeSummary', () => {
  it('全部域为空 → 全体成员（text 与 full 一致）', () => {
    expect(scopeSummary(scope())).toEqual({ text: '全体成员', full: '全体成员' })
  })

  it('可读标签域直接展示名字', () => {
    expect(scopeSummary(scope({ roleIds: ['管理员角色'] })).text).toBe('管理员角色')
    expect(scopeSummary(scope({ departmentIds: ['财务部', '人事部'] })).text).toBe('财务部、人事部')
  })

  it('ID 域以「N 个X」计数呈现', () => {
    expect(scopeSummary(scope({ toolIds: ['a', 'b', 'c'] })).text).toBe('3 个工具')
    expect(scopeSummary(scope({ mcpServerIds: ['x'] })).text).toBe('1 个MCP')
  })

  it('可读域与 ID 域可混合（≤2 项顿号连接）', () => {
    const r = scopeSummary(scope({ roleIds: ['财务部'], toolIds: ['a', 'b'] }))
    expect(r.text).toBe('财务部、2 个工具')
    expect(r.full).toBe('财务部、2 个工具')
  })

  it('超过 2 项时 text 截断为「首项 等 N 项」、full 保留完整列表', () => {
    const r = scopeSummary(
      scope({ roleIds: ['角色A', '角色B'], toolIds: ['a'], skillIds: ['s'] })
    )
    // 角色A、角色B、1 个工具、1 个技能 = 4 项
    expect(r.text).toBe('角色A 等 4 项')
    expect(r.full).toBe('角色A、角色B、1 个工具、1 个技能')
  })

  it('覆盖全部 12 个域（无遗漏、顺序为可读域在前 ID 域在后）', () => {
    const r = scopeSummary(
      scope({
        roleIds: ['R'],
        departmentIds: ['D'],
        userIds: ['U'],
        domains: ['example.com'],
        directories: ['/ws'],
        toolIds: ['t'],
        skillIds: ['s'],
        mcpServerIds: ['m'],
        dataSourceIds: ['ds'],
        apiIds: ['api'],
        agentIds: ['ag'],
        projectIds: ['p']
      })
    )
    expect(r.full).toBe(
      'R、D、U、example.com、/ws、1 个工具、1 个技能、1 个MCP、1 个数据源、1 个API、1 个智能体、1 个项目'
    )
    expect(r.text).toBe('R 等 12 项')
  })
})
