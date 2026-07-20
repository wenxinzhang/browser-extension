/**
 * 安全策略服务纯逻辑单元测试
 *
 * 覆盖 securityService：riskRank、checkCommand（词边界防误报）、evaluateTool（风险门禁/白名单/黑名单）、
 * requiresApproval/requiresConfirmation。均显式传入 policy，避开 chrome.storage 依赖。
 */
import { describe, it, expect } from 'vitest'
import {
  riskRank,
  checkCommand,
  evaluateTool,
  requiresApproval,
  requiresConfirmation
} from '../src/core/security/securityService'
import { defaultSecurityPolicy, emptyToolPermissions, defaultToolRuntime } from '../src/core/store/settings'
import type { ToolConfig, ToolRiskLevel } from '../src/core/types'

const policy = defaultSecurityPolicy()

function mkTool(over: Partial<ToolConfig> = {}): ToolConfig {
  return {
    id: 't1',
    name: 't1',
    code: 't1',
    description: '',
    category: 'cli',
    status: 'enabled',
    enabled: true,
    riskLevel: 'L1',
    version: 'v1.0.0',
    permissions: emptyToolPermissions(),
    runtime: defaultToolRuntime(),
    ...over
  }
}

describe('riskRank', () => {
  it('L0-L5 映射为 0-5', () => {
    const levels: ToolRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']
    levels.forEach((l, i) => expect(riskRank(l)).toBe(i))
  })
})

describe('checkCommand 词边界', () => {
  it('sudo 命中整词，但不误伤 pseudo', async () => {
    expect((await checkCommand('sudo rm file', policy)).blocked).toBe(true)
    expect((await checkCommand('generate pseudo data', policy)).blocked).toBe(false)
  })

  it('命中返回具体模式，大小写不敏感', async () => {
    const r = await checkCommand('RM -RF /', policy)
    expect(r.blocked).toBe(true)
    expect(r.pattern).toBe('rm -rf')
  })

  it('含特殊字符的 fork bomb 模式仍能命中', async () => {
    expect((await checkCommand(':(){:|:&};:', policy)).blocked).toBe(true)
  })

  it('空命令/无命中返回 false', async () => {
    expect((await checkCommand(undefined, policy)).blocked).toBe(false)
    expect((await checkCommand('ls -la', policy)).blocked).toBe(false)
  })
})

describe('evaluateTool 策略门禁', () => {
  it('合规工具无违规', async () => {
    const { violations } = await evaluateTool(mkTool({ riskLevel: 'L1' }), policy)
    expect(violations).toEqual([])
  })

  it('L4 且允许自动执行 → 违反禁止自动执行门禁', async () => {
    const { violations } = await evaluateTool(
      mkTool({ riskLevel: 'L4', permissions: { ...emptyToolPermissions(), allowAutoExecute: true } }),
      policy
    )
    expect(violations.some((v) => v.includes('禁止自动执行'))).toBe(true)
  })

  it('超过免审批上限却未开审批 → 违规', async () => {
    const { violations } = await evaluateTool(
      mkTool({ riskLevel: 'L3', permissions: { ...emptyToolPermissions(), requireApproval: false } }),
      policy
    )
    expect(violations.some((v) => v.includes('审批'))).toBe(true)
  })

  it('目录超出全局白名单 → 违规', async () => {
    const p = { ...policy, allowedDirectories: ['/safe'] }
    const { violations } = await evaluateTool(
      mkTool({ permissions: { ...emptyToolPermissions(), allowedDirectories: ['/etc'] } }),
      p
    )
    expect(violations.some((v) => v.includes('目录'))).toBe(true)
  })

  it('命令命中黑名单 → 违规', async () => {
    const { violations } = await evaluateTool(mkTool({ command: 'sudo reboot' }), policy)
    expect(violations.some((v) => v.includes('黑名单'))).toBe(true)
  })
})

describe('requiresApproval / requiresConfirmation', () => {
  it('风险超过免审批上限即需审批', async () => {
    expect(await requiresApproval(mkTool({ riskLevel: 'L3' }), policy)).toBe(true)
    expect(await requiresApproval(mkTool({ riskLevel: 'L1' }), policy)).toBe(false)
  })

  it('风险达到确认门槛即需二次确认', async () => {
    expect(await requiresConfirmation(mkTool({ riskLevel: 'L3' }), policy)).toBe(true)
    expect(await requiresConfirmation(mkTool({ riskLevel: 'L2' }), policy)).toBe(false)
  })
})
