/**
 * 工具运行护栏单元测试
 *
 * 覆盖 executeWithGuards：无配置时执行一次、成功直接返回、失败返回错误结果、
 * 父信号中断透传。默认闸门（无 storage）下 timeout=0/retry=0，行为确定。
 */
import { describe, it, expect, afterEach } from 'vitest'
import { executeWithGuards } from '../src/core/tools/toolRuntime'
import { __setGateForTest, gateDecision, gateRuntime, isNavigationAllowed } from '../src/core/tools/toolGate'
import type { ToolResult } from '../src/core/types'

const ok = (content: string): ToolResult => ({ content, isError: false })
const err = (content: string): ToolResult => ({ content, isError: true })

// 每个用例后清空闸门注入，避免相互污染
afterEach(() => __setGateForTest([]))

describe('executeWithGuards（默认闸门：无超时/无重试）', () => {
  it('成功结果直接返回，且只执行一次', async () => {
    let calls = 0
    const r = await executeWithGuards('unknown-tool', async () => {
      calls++
      return ok('done')
    })
    expect(r).toEqual({ content: 'done', isError: false })
    expect(calls).toBe(1)
  })

  it('错误结果原样返回（默认不重试）', async () => {
    let calls = 0
    const r = await executeWithGuards('unknown-tool', async () => {
      calls++
      return err('boom')
    })
    expect(r.isError).toBe(true)
    expect(calls).toBe(1)
  })

  it('执行抛异常时捕获为错误结果，不外抛', async () => {
    const r = await executeWithGuards('unknown-tool', async () => {
      throw new Error('kaboom')
    })
    expect(r.isError).toBe(true)
    expect(r.content).toContain('kaboom')
  })

  it('父信号已中断时不执行，返回中断结果', async () => {
    const ac = new AbortController()
    ac.abort()
    let calls = 0
    const r = await executeWithGuards(
      'unknown-tool',
      async () => {
        calls++
        return ok('should-not-run')
      },
      ac.signal
    )
    expect(calls).toBe(0)
    expect(r.isError).toBe(true)
  })

  it('把生效的中断信号透传给执行器', async () => {
    let received: AbortSignal | undefined
    await executeWithGuards('unknown-tool', async (s) => {
      received = s
      return ok('ok')
    })
    expect(received).toBeInstanceOf(AbortSignal)
  })
})

describe('executeWithGuards（超时/重试，经闸门注入）', () => {
  it('超时按“秒”换算：timeout=1 表示 1000ms，快于此则不超时', async () => {
    __setGateForTest([{ name: 'fast', enabled: true, runtime: { timeout: 1 } }])
    const r = await executeWithGuards('fast', async () => {
      await new Promise((res) => setTimeout(res, 20))
      return ok('done')
    })
    // 若把 1 当 1ms，20ms 的任务必超时；正确按 1000ms 则成功
    expect(r).toEqual({ content: 'done', isError: false })
  })

  it('真正超时返回超时结果，且提示为秒', async () => {
    __setGateForTest([{ name: 'slow', enabled: true, runtime: { timeout: 1 } }])
    const r = await executeWithGuards('slow', () => new Promise<ToolResult>(() => {}))
    expect(r.isError).toBe(true)
    expect(r.content).toContain('超时')
    expect(r.content).toContain('1s')
  })

  it('超时不重试（即使配了 retryCount），避免重复触发不可逆动作', async () => {
    __setGateForTest([{ name: 'slow', enabled: true, runtime: { timeout: 1, retryCount: 3 } }])
    let calls = 0
    const r = await executeWithGuards('slow', () => {
      calls++
      return new Promise<ToolResult>(() => {}) // 永不 resolve → 必超时
    })
    expect(r.isError).toBe(true)
    expect(calls).toBe(1) // 只执行一次，超时后不重试
  })

  it('正常错误结果会按 retryCount 重试', async () => {
    __setGateForTest([{ name: 'flaky', enabled: true, runtime: { retryCount: 2 } }])
    let calls = 0
    const r = await executeWithGuards('flaky', async () => {
      calls++
      return calls < 3 ? err('transient') : ok('recovered')
    })
    expect(r).toEqual({ content: 'recovered', isError: false })
    expect(calls).toBe(3) // 首次 + 2 次重试
  })
})

describe('gateDecision / gateRuntime（经闸门注入）', () => {
  it('高风险工具（显式 requireApproval）判定需审批与确认', () => {
    __setGateForTest([{ name: 'danger', enabled: true, riskLevel: 'L4', permissions: { requireApproval: true } }])
    const d = gateDecision('danger')
    expect(d.needsApproval).toBe(true)
    expect(d.needsConfirmation).toBe(true)
    expect(d.riskLevel).toBe('L4')
  })

  it('低风险工具默认不需审批/确认', () => {
    __setGateForTest([{ name: 'safe', enabled: true, riskLevel: 'L1' }])
    const d = gateDecision('safe')
    expect(d.needsApproval).toBe(false)
    expect(d.needsConfirmation).toBe(false)
  })

  it('gateRuntime 返回注入的超时/重试', () => {
    __setGateForTest([{ name: 'x', enabled: true, runtime: { timeout: 5, retryCount: 2 } }])
    expect(gateRuntime('x')).toEqual({ timeout: 5, retryCount: 2 })
  })
})

describe('isNavigationAllowed（域名白名单，经闸门注入）', () => {
  it('白名单为空时不限制', () => {
    __setGateForTest([], { allowedDomains: [] })
    expect(isNavigationAllowed('https://anything.com/x').allowed).toBe(true)
  })

  it('命中白名单域名及其子域', () => {
    __setGateForTest([], { allowedDomains: ['example.com'] })
    expect(isNavigationAllowed('https://example.com/a').allowed).toBe(true)
    expect(isNavigationAllowed('https://app.example.com/a').allowed).toBe(true)
  })

  it('相似诱骗域名不被误放行', () => {
    __setGateForTest([], { allowedDomains: ['example.com'] })
    expect(isNavigationAllowed('https://evil-example.com').allowed).toBe(false)
    expect(isNavigationAllowed('https://example.com.evil.com').allowed).toBe(false)
  })

  it('无法解析的 URL 保守拒绝', () => {
    __setGateForTest([], { allowedDomains: ['example.com'] })
    expect(isNavigationAllowed('not a url').allowed).toBe(false)
  })
})
