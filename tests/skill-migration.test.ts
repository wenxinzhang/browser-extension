/**
 * 技能迁移与服务纯函数单元测试
 *
 * 覆盖：
 * - migrateSkill：旧 Skill（6 字段）无损升级为 SkillConfig（补齐分类/状态/风险/触发/权限/版本等），
 *   且保留运行时消费方依赖的 id/name/icon/promptTemplate/context/builtin。
 * - buildSeedSkills / buildSeedLogs：种子结构合法、覆盖分类、日志与技能关联正确。
 * - scanDangerousCommand / maskSecrets：安全扫描与脱敏。
 */
import { describe, it, expect } from 'vitest'
import { migrateSkill, type LegacySkill } from '../src/core/store/settings'
import { buildSeedSkills, buildSeedLogs } from '../src/core/skills/seed'
import { scanDangerousCommand, maskSecrets, parseUpload } from '../src/core/skills/skillService'

describe('migrateSkill', () => {
  it('旧 Skill 无损升级为 SkillConfig 并补齐管理字段', () => {
    const legacy: LegacySkill = {
      id: 's1',
      name: '翻译选中',
      icon: '🌐',
      promptTemplate: '请翻译选中文本',
      context: 'selection',
      builtin: true
    }
    const s = migrateSkill(legacy)

    // 保留运行时依赖字段
    expect(s.id).toBe('s1')
    expect(s.name).toBe('翻译选中')
    expect(s.icon).toBe('🌐')
    expect(s.promptTemplate).toBe('请翻译选中文本')
    expect(s.context).toBe('selection')
    expect(s.builtin).toBe(true)
    // 补齐管理字段
    expect(s.code).toBe('s1')
    expect(s.category).toBe('generation') // context!=none → 生成类
    expect(s.status).toBe('enabled')
    expect(s.enabled).toBe(true)
    expect(s.riskLevel).toBe('L0')
    expect(s.version).toBe('v1.0.0')
    expect(s.triggerRules.keywords).toEqual([])
    expect(s.permissions.requireApproval).toBe(false)
    expect(s.versions.length).toBe(1)
    expect(s.invocationCount7d).toBe(0)
    expect(s.createdAt).toBeTruthy()
  })

  it('无上下文技能归为查询类；enabled=false 时 status=disabled', () => {
    const s = migrateSkill({ id: 's2', name: 'x', context: 'none', enabled: false })
    expect(s.category).toBe('query')
    expect(s.status).toBe('disabled')
    expect(s.enabled).toBe(false)
  })

  it('已是新结构时不覆盖已有字段', () => {
    const s = migrateSkill({
      id: 's3',
      name: 'y',
      category: 'cli',
      riskLevel: 'L3',
      version: 'v2.0.0',
      invocationCount7d: 99
    })
    expect(s.category).toBe('cli')
    expect(s.riskLevel).toBe('L3')
    expect(s.version).toBe('v2.0.0')
    expect(s.invocationCount7d).toBe(99)
  })

  it('保留 workflow 类剧本正文（playbook）与命中统计', () => {
    const s = migrateSkill({
      id: 's4',
      name: '搜索剧本',
      category: 'workflow',
      playbook: {
        intent: '在站内搜索关键词',
        planSteps: ['打开首页', '输入关键词', '提交'],
        actionHints: ['搜索优先 input_text(submit:true)'],
        sourceExample: '示例任务原文',
        hitTotal: 5,
        hitSuccess: 4,
        lastHitAt: 1234
      }
    })
    // 剧本正文不能在迁移中被丢弃（否则永远匹配不上、无法注入）
    expect(s.playbook).toBeDefined()
    expect(s.playbook?.intent).toBe('在站内搜索关键词')
    expect(s.playbook?.planSteps).toEqual(['打开首页', '输入关键词', '提交'])
    expect(s.playbook?.actionHints).toEqual(['搜索优先 input_text(submit:true)'])
    // 命中统计需完好，供成功率排序
    expect(s.playbook?.hitTotal).toBe(5)
    expect(s.playbook?.hitSuccess).toBe(4)
    expect(s.playbook?.lastHitAt).toBe(1234)
  })

  it('无 playbook 的技能迁移后 playbook 为 undefined', () => {
    const s = migrateSkill({ id: 's5', name: 'x', context: 'none' })
    expect(s.playbook).toBeUndefined()
  })
})

describe('buildSeedSkills / buildSeedLogs', () => {
  const now = 1_700_000_000_000
  const seeds = buildSeedSkills(now)

  it('种子数量>10（触发分页）且覆盖全部 6 个分类', () => {
    expect(seeds.length).toBeGreaterThan(10)
    const cats = new Set(seeds.map((s) => s.category))
    expect(cats).toEqual(new Set(['query', 'generation', 'operation', 'cli', 'decision', 'workflow']))
  })

  it('高风险技能(L4)默认停用', () => {
    const migrate = seeds.find((s) => s.code === 'db-migrate')
    expect(migrate?.riskLevel).toBe('L4')
    expect(migrate?.enabled).toBe(false)
  })

  it('成功数=调用数-失败数，且非负', () => {
    for (const s of seeds) {
      expect(s.successCount7d).toBe(s.invocationCount7d - s.failureCount7d)
      expect(s.successCount7d).toBeGreaterThanOrEqual(0)
    }
  })

  it('种子日志关联到存在的技能且状态合法', () => {
    const logs = buildSeedLogs(seeds, now)
    const ids = new Set(seeds.map((s) => s.id))
    expect(logs.length).toBeGreaterThan(0)
    for (const l of logs) {
      expect(ids.has(l.skillId)).toBe(true)
      expect(['success', 'failed']).toContain(l.status)
    }
  })
})

describe('scanDangerousCommand', () => {
  it('命中高危命令', () => {
    expect(scanDangerousCommand('rm -rf /').length).toBeGreaterThan(0)
    expect(scanDangerousCommand('DROP TABLE users').length).toBeGreaterThan(0)
    expect(scanDangerousCommand('sudo shutdown now').length).toBeGreaterThan(0)
  })
  it('普通命令不误报', () => {
    expect(scanDangerousCommand('npm run build')).toEqual([])
    expect(scanDangerousCommand(undefined)).toEqual([])
  })
})

describe('maskSecrets', () => {
  it('脱敏密钥与 token', () => {
    expect(maskSecrets('api_key=abcdef123456')).not.toContain('abcdef123456')
    expect(maskSecrets('token: ghp_abcdefghijklmn')).toContain('••••••')
    expect(maskSecrets('Authorization: Bearer abcdef123456')).toContain('••••••')
  })
  it('普通文本不变', () => {
    expect(maskSecrets('hello world')).toBe('hello world')
  })
})

describe('parseUpload', () => {
  it('JSON 缺 name/code 时生成占位名与 slug 标识，并给出告警', () => {
    const { skill, warnings } = parseUpload('x.json', JSON.stringify({ description: 'demo' }))
    expect(skill.name).toBeTruthy()
    expect(skill.code).toBeTruthy()
    // code 应为合法 slug（小写字母数字与短横线）
    expect(skill.code).toMatch(/^[a-z0-9-]+$/)
    expect(warnings.length).toBeGreaterThanOrEqual(2)
  })

  it('由名称生成 slug 标识', () => {
    const { skill } = parseUpload('x.json', JSON.stringify({ name: 'Backend Code Gen!!' }))
    expect(skill.code).toBe('backend-code-gen')
  })

  it('命中危险命令 → 强制高风险且默认停用', () => {
    const { skill, warnings } = parseUpload(
      'x.json',
      JSON.stringify({ name: 'danger', code: 'danger', command: 'rm -rf /' })
    )
    expect(skill.enabled).toBe(false)
    expect(['L3', 'L4', 'L5']).toContain(skill.riskLevel)
    expect(warnings.some((w) => w.includes('高危'))).toBe(true)
  })

  it('解析 SKILL.md 前置元数据', () => {
    const md = ['---', 'name: 我的技能', 'code: my-skill', '---', '正文描述'].join('\n')
    const { skill } = parseUpload('SKILL.md', md)
    expect(skill.name).toBe('我的技能')
    expect(skill.code).toBe('my-skill')
    expect(skill.description).toContain('正文描述')
  })

  it('不支持的格式抛错', () => {
    expect(() => parseUpload('x.txt', 'whatever')).toThrow()
  })

  it('非法 JSON 抛错', () => {
    expect(() => parseUpload('x.json', '{bad json')).toThrow()
  })
})
