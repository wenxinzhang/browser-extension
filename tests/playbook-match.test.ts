/**
 * 任务剧本匹配注入 —— 纯函数单元测试
 *
 * 覆盖不依赖模型/存储的纯逻辑：
 * - successRate：无历史给 0.5，有历史算比率
 * - matchScore：关键词/正则命中累加，排除词否决
 * - matchPlaybooks：仅纳入启用+workflow+有 playbook；按成功率→优先级→强度→时间排序
 * - assembleInline：2 条并列 / 超预算降级 1 条 / 单条超预算截断
 * - playbooksFingerprint：随命中数/版本变化
 */
import { describe, it, expect } from 'vitest'
import type { SkillConfig, PlaybookBody, SkillTriggerRule } from '../src/core/types'
import {
  successRate,
  matchScore,
  matchPlaybooks,
  assembleInline,
  playbooksFingerprint,
  renderPlaybookBlock,
  type MatchedPlaybook
} from '../src/core/agent/playbook/match'

function rules(p: Partial<SkillTriggerRule>): SkillTriggerRule {
  return {
    keywords: p.keywords ?? [],
    excludedKeywords: p.excludedKeywords ?? [],
    regexPatterns: p.regexPatterns ?? [],
    priority: p.priority ?? 0,
    autoTrigger: p.autoTrigger ?? true,
    requireConfirmation: p.requireConfirmation ?? false,
    confidenceThreshold: p.confidenceThreshold
  }
}

function pb(p: Partial<PlaybookBody>): PlaybookBody {
  return {
    intent: p.intent ?? '意图',
    planSteps: p.planSteps ?? ['步骤一', '步骤二'],
    actionHints: p.actionHints ?? [],
    hitTotal: p.hitTotal ?? 0,
    hitSuccess: p.hitSuccess ?? 0,
    lastHitAt: p.lastHitAt
  }
}

function skill(p: Partial<SkillConfig>): SkillConfig {
  return {
    id: p.id ?? Math.random().toString(36).slice(2),
    name: p.name ?? '剧本',
    icon: '🎬',
    promptTemplate: '',
    context: 'none',
    builtin: false,
    code: p.code ?? 'pb',
    description: '',
    category: p.category ?? 'workflow',
    status: 'enabled',
    enabled: p.enabled ?? true,
    riskLevel: 'L0',
    version: p.version ?? 'v1.0.0',
    capabilities: [],
    triggerRules: p.triggerRules ?? rules({}),
    permissions: {
      requiredToolIds: [], requiredMcpServerIds: [], allowedApiIds: [],
      allowedDomains: [], allowedDirectories: [], allowedRoles: [],
      requireApproval: false, allowAutoExecute: true
    },
    applicableAgentIds: [],
    timeout: 60, retryCount: 0, versions: [],
    invocationCount7d: 0, successCount7d: 0, failureCount7d: 0,
    playbook: p.playbook
  }
}

describe('successRate', () => {
  it('无命中历史给中性 0.5', () => {
    expect(successRate(pb({ hitTotal: 0 }))).toBe(0.5)
  })
  it('有历史算比率', () => {
    expect(successRate(pb({ hitTotal: 10, hitSuccess: 9 }))).toBeCloseTo(0.9)
  })
})

describe('matchScore', () => {
  it('关键词命中累加', () => {
    const s = skill({ triggerRules: rules({ keywords: ['B站', '播放'] }) })
    expect(matchScore(s, '在B站播放视频')).toBe(2)
  })
  it('排除词否决', () => {
    const s = skill({ triggerRules: rules({ keywords: ['播放'], excludedKeywords: ['下载'] }) })
    expect(matchScore(s, '播放并下载视频')).toBe(0)
  })
  it('正则命中累加', () => {
    const s = skill({ triggerRules: rules({ regexPatterns: ['\\d+集'] }) })
    expect(matchScore(s, '看182集')).toBe(1)
  })
  it('非法正则不抛错', () => {
    const s = skill({ triggerRules: rules({ regexPatterns: ['('] }) })
    expect(matchScore(s, '任意')).toBe(0)
  })
  it('不命中返回 0', () => {
    const s = skill({ triggerRules: rules({ keywords: ['购物'] }) })
    expect(matchScore(s, '在B站播放视频')).toBe(0)
  })
})

describe('matchPlaybooks', () => {
  it('排除未启用/非 workflow/无 playbook 的技能', () => {
    const skills = [
      skill({ id: 'disabled', enabled: false, triggerRules: rules({ keywords: ['播放'] }), playbook: pb({}) }),
      skill({ id: 'notwf', category: 'query', triggerRules: rules({ keywords: ['播放'] }), playbook: pb({}) }),
      skill({ id: 'nopb', triggerRules: rules({ keywords: ['播放'] }), playbook: undefined }),
      skill({ id: 'ok', triggerRules: rules({ keywords: ['播放'] }), playbook: pb({}) })
    ]
    const m = matchPlaybooks('播放视频', skills)
    expect(m.map((x) => x.skill.id)).toEqual(['ok'])
  })

  it('按成功率降序排序', () => {
    const skills = [
      skill({ id: 'low', triggerRules: rules({ keywords: ['播放'] }), playbook: pb({ hitTotal: 10, hitSuccess: 5 }) }),
      skill({ id: 'high', triggerRules: rules({ keywords: ['播放'] }), playbook: pb({ hitTotal: 10, hitSuccess: 9 }) })
    ]
    const m = matchPlaybooks('播放', skills)
    expect(m[0].skill.id).toBe('high')
  })

  it('成功率相同按触发优先级排序', () => {
    const skills = [
      skill({ id: 'lowp', triggerRules: rules({ keywords: ['播放'], priority: 1 }), playbook: pb({ hitTotal: 10, hitSuccess: 9 }) }),
      skill({ id: 'highp', triggerRules: rules({ keywords: ['播放'], priority: 5 }), playbook: pb({ hitTotal: 10, hitSuccess: 9 }) })
    ]
    const m = matchPlaybooks('播放', skills)
    expect(m[0].skill.id).toBe('highp')
  })
})

describe('assembleInline', () => {
  const mk = (id: string, hitTotal = 10, hitSuccess = 9): MatchedPlaybook => ({
    skill: skill({ id }),
    playbook: pb({ intent: `意图${id}`, hitTotal, hitSuccess }),
    score: 1
  })

  it('2 条时并列注入思路 A/B', () => {
    const text = assembleInline([mk('a'), mk('b')])
    expect(text).toContain('思路 A')
    expect(text).toContain('思路 B')
    expect(text).toContain('已验证的成功经验')
  })

  it('2 条超预算降级为 1 条', () => {
    // 预算取单条与并列长度之间：单条可容纳、并列超出，强制降级
    const text = assembleInline([mk('a'), mk('b')], 90)
    expect(text).not.toContain('思路 B')
    expect(text.length).toBeLessThanOrEqual(90)
  })

  it('单条超预算截断到预算内', () => {
    const big = {
      skill: skill({ id: 'big' }),
      playbook: pb({ intent: '很长的意图'.repeat(50), planSteps: ['步骤'.repeat(50)] }),
      score: 1
    }
    const text = assembleInline([big], 100)
    expect(text.length).toBeLessThanOrEqual(100)
  })
})

describe('playbooksFingerprint', () => {
  it('随命中数变化', () => {
    const a: MatchedPlaybook = { skill: skill({ id: 'x', version: 'v1.0.0' }), playbook: pb({ hitTotal: 1 }), score: 1 }
    const b: MatchedPlaybook = { skill: skill({ id: 'x', version: 'v1.0.0' }), playbook: pb({ hitTotal: 2 }), score: 1 }
    expect(playbooksFingerprint([a])).not.toBe(playbooksFingerprint([b]))
  })

  it('相同集合指纹稳定', () => {
    const a: MatchedPlaybook = { skill: skill({ id: 'x', version: 'v1.0.0' }), playbook: pb({ hitTotal: 3 }), score: 1 }
    const a2: MatchedPlaybook = { skill: skill({ id: 'x', version: 'v1.0.0' }), playbook: pb({ hitTotal: 3 }), score: 1 }
    expect(playbooksFingerprint([a])).toBe(playbooksFingerprint([a2]))
  })
})

describe('renderPlaybookBlock', () => {
  it('已复用剧本显示成功率与命中数', () => {
    const m: MatchedPlaybook = { skill: skill({ id: 'x' }), playbook: pb({ hitTotal: 12, hitSuccess: 11 }), score: 1 }
    const text = renderPlaybookBlock(m, '思路 A')
    expect(text).toContain('思路 A')
    expect(text).toContain('命中 12 次')
  })
  it('未复用剧本显示"尚未复用"', () => {
    const m: MatchedPlaybook = { skill: skill({ id: 'x' }), playbook: pb({ hitTotal: 0 }), score: 1 }
    expect(renderPlaybookBlock(m)).toContain('尚未复用')
  })
})
