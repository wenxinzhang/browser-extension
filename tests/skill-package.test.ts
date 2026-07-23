/**
 * Skill 文件包编译层单元测试
 *
 * 覆盖：
 * - parseFrontMatter：约定字段解析、行内数组、未知字段透传 extra、非法枚举回退
 * - compileSkill：SKILL.md → SkillConfig，保留运行时消费字段；playbook.json 承载剧本
 * - serializeSkill：SkillConfig → 文件包，保留附属文件，仅覆盖 SKILL.md/playbook.json
 * - 往返一致性：serialize → compile 关键字段不丢
 */
import { describe, it, expect } from 'vitest'
import {
  parseFrontMatter,
  compileSkill,
  serializeSkill,
  buildSkillMd,
  getSkillMd,
  upsertFrontMatterScalar,
  SKILL_MD,
  PLAYBOOK_JSON,
  META_JSON
} from '../src/core/skills/skillPackage'
import { migrateSkill } from '../src/core/store/settings'
import type { SkillPackage } from '../src/core/types'

describe('parseFrontMatter', () => {
  it('解析约定字段与行内数组，未知字段进 extra', () => {
    const fm = [
      'name: 后端代码生成',
      'code: backend-codegen',
      'icon: ⚡',
      'category: generation',
      'riskLevel: L3',
      'version: v1.2.0',
      'context: none',
      'enabled: true',
      'applicableAgents: [planner, navigator]',
      'triggerKeywords: [生成后端, 创建模块]',
      'author: alice'
    ].join('\n')
    const m = parseFrontMatter(fm)
    expect(m.name).toBe('后端代码生成')
    expect(m.code).toBe('backend-codegen')
    expect(m.category).toBe('generation')
    expect(m.riskLevel).toBe('L3')
    expect(m.enabled).toBe(true)
    expect(m.applicableAgents).toEqual(['planner', 'navigator'])
    expect(m.triggerKeywords).toEqual(['生成后端', '创建模块'])
    expect(m.extra).toEqual({ author: 'alice' })
  })

  it('非法枚举值回退（忽略，不写入）', () => {
    const m = parseFrontMatter('category: nonsense\nriskLevel: L9\ncontext: weird')
    expect(m.category).toBeUndefined()
    expect(m.riskLevel).toBeUndefined()
    expect(m.context).toBeUndefined()
  })

  it('跳过注释与空行', () => {
    const m = parseFrontMatter('# 注释\n\nname: 测试\n')
    expect(m.name).toBe('测试')
  })
})

describe('compileSkill', () => {
  const pkg: SkillPackage = {
    code: 'backend-codegen',
    source: 'installed',
    updatedAt: '2026-07-22T00:00:00.000Z',
    files: [
      {
        path: SKILL_MD,
        content: buildSkillMd(
          migrateSkill({
            id: 'x',
            name: '后端代码生成',
            code: 'backend-codegen',
            icon: '⚡',
            promptTemplate: '生成后端代码：{{context}}',
            category: 'generation',
            riskLevel: 'L3',
            version: 'v1.2.0',
            applicableAgentIds: ['planner'],
            triggerRules: {
              keywords: ['生成后端'],
              excludedKeywords: [],
              regexPatterns: [],
              priority: 1,
              autoTrigger: false,
              requireConfirmation: true
            }
          })
        ),
        size: 0
      }
    ]
  }

  it('编译产出保留运行时消费字段', () => {
    const cfg = compileSkill(pkg, { id: 'stable-id' })
    expect(cfg.id).toBe('stable-id')
    expect(cfg.code).toBe('backend-codegen')
    expect(cfg.name).toBe('后端代码生成')
    expect(cfg.icon).toBe('⚡')
    expect(cfg.promptTemplate).toContain('生成后端代码')
    expect(cfg.category).toBe('generation')
    expect(cfg.riskLevel).toBe('L3')
    expect(cfg.applicableAgentIds).toEqual(['planner'])
    expect(cfg.triggerRules.keywords).toEqual(['生成后端'])
  })

  it('builtin 来源编译为 builtin=true', () => {
    const cfg = compileSkill({ ...pkg, source: 'builtin' })
    expect(cfg.builtin).toBe(true)
  })

  it('playbook.json 承载剧本正文', () => {
    const withPb: SkillPackage = {
      ...pkg,
      files: [
        ...pkg.files,
        {
          path: PLAYBOOK_JSON,
          content: JSON.stringify({
            intent: '搜索并播放',
            planSteps: ['打开首页', '搜索'],
            actionHints: [],
            hitTotal: 3,
            hitSuccess: 2
          }),
          size: 0
        }
      ]
    }
    const cfg = compileSkill(withPb)
    expect(cfg.playbook?.intent).toBe('搜索并播放')
    expect(cfg.playbook?.hitTotal).toBe(3)
  })
})

describe('serializeSkill 往返', () => {
  it('serialize → compile 关键字段不丢，且保留附属文件', () => {
    const cfg = migrateSkill({
      id: 'id1',
      name: '数据导出',
      code: 'data-export',
      icon: '📊',
      promptTemplate: '导出数据',
      category: 'operation',
      riskLevel: 'L1',
      version: 'v2.0.0',
      context: 'page',
      enabled: true,
      applicableAgentIds: ['planner', 'navigator'],
      triggerRules: {
        keywords: ['导出', '下载'],
        excludedKeywords: [],
        regexPatterns: [],
        priority: 1,
        autoTrigger: false,
        requireConfirmation: true
      }
    })
    const existing: SkillPackage = {
      code: 'data-export',
      source: 'installed',
      updatedAt: '2026-07-01T00:00:00.000Z',
      files: [
        { path: SKILL_MD, content: 'old', size: 3 },
        { path: 'references/api.md', content: '# API', size: 5 },
        { path: 'scripts/run.py', content: 'print(1)', size: 8 }
      ]
    }
    const pkg = serializeSkill(cfg, existing)
    // 附属文件保留
    expect(pkg.files.some((f) => f.path === 'references/api.md')).toBe(true)
    expect(pkg.files.some((f) => f.path === 'scripts/run.py')).toBe(true)
    // SKILL.md 被覆盖为新内容
    expect(getSkillMd(pkg)?.content).not.toBe('old')

    const back = compileSkill(pkg, { id: 'id1' })
    expect(back.name).toBe('数据导出')
    expect(back.code).toBe('data-export')
    expect(back.icon).toBe('📊')
    expect(back.category).toBe('operation')
    expect(back.riskLevel).toBe('L1')
    expect(back.version).toBe('v2.0.0')
    expect(back.context).toBe('page')
    expect(back.applicableAgentIds).toEqual(['planner', 'navigator'])
    expect(back.triggerRules.keywords).toEqual(['导出', '下载'])
    expect(back.promptTemplate).toBe('导出数据')
  })

  it('剧本技能往返保留 playbook', () => {
    const cfg = migrateSkill({
      id: 'pb1',
      name: '播放剧本',
      code: 'play-book',
      icon: '🎬',
      promptTemplate: '',
      category: 'workflow',
      playbook: {
        intent: '播放视频',
        planSteps: ['搜索', '点击播放'],
        actionHints: ['优先 submit'],
        hitTotal: 5,
        hitSuccess: 4
      }
    })
    const pkg = serializeSkill(cfg)
    expect(pkg.files.some((f) => f.path === PLAYBOOK_JSON)).toBe(true)
    const back = compileSkill(pkg, { id: 'pb1' })
    expect(back.playbook?.intent).toBe('播放视频')
    expect(back.playbook?.planSteps).toEqual(['搜索', '点击播放'])
    expect(back.playbook?.hitSuccess).toBe(4)
  })

  it('meta.json 承载 triggerRules 全字段/权限/超时，往返零丢失（HIGH-1 回归）', () => {
    const cfg = migrateSkill({
      id: 'm1',
      name: '触发器技能',
      code: 'trigger-skill',
      icon: '⚙️',
      promptTemplate: '执行',
      category: 'operation',
      // triggerRules 全字段——旧实现只写 keywords，其余被硬编码默认值抹平
      triggerRules: {
        keywords: ['触发'],
        excludedKeywords: ['忽略'],
        regexPatterns: ['^go-\\d+$'],
        priority: 7,
        autoTrigger: true,
        requireConfirmation: false
      },
      timeout: 120,
      retryCount: 3,
      applicableAgentIds: ['planner']
    })
    const pkg = serializeSkill(cfg)
    // meta.json 存在
    expect(pkg.files.some((f) => f.path === META_JSON)).toBe(true)
    const back = compileSkill(pkg, { id: 'm1' })
    // triggerRules 全字段还原（不再被抹平）
    expect(back.triggerRules.excludedKeywords).toEqual(['忽略'])
    expect(back.triggerRules.regexPatterns).toEqual(['^go-\\d+$'])
    expect(back.triggerRules.priority).toBe(7)
    expect(back.triggerRules.autoTrigger).toBe(true)
    expect(back.triggerRules.requireConfirmation).toBe(false)
    // 权限/超时/重试也不丢
    expect(back.timeout).toBe(120)
    expect(back.retryCount).toBe(3)
  })

  it('含引号/反斜杠的描述、含中文逗号的关键词往返不被破坏（转义 MEDIUM 回归）', () => {
    const cfg = migrateSkill({
      id: 'e1',
      name: '转义测试',
      code: 'escape-test',
      icon: '🔧',
      promptTemplate: 'x',
      description: '他说"你好"，路径 C:\\tmp',
      category: 'query',
      triggerRules: {
        keywords: ['查询，检索', '普通'],
        excludedKeywords: [],
        regexPatterns: [],
        priority: 1,
        autoTrigger: false,
        requireConfirmation: true
      }
    })
    const pkg = serializeSkill(cfg)
    const back = compileSkill(pkg, { id: 'e1' })
    expect(back.description).toBe('他说"你好"，路径 C:\\tmp')
    // triggerRules 走 meta.json，中文逗号关键词完整保留
    expect(back.triggerRules.keywords).toEqual(['查询，检索', '普通'])
  })

  it('parseFrontMatter：含中文逗号的行内数组元素不被误切', () => {
    // front-matter 手写路径（无 meta.json）：JSON 字符串元素含中文逗号
    const fm = 'triggerKeywords: ["查询，检索", 普通]'
    const m = parseFrontMatter(fm)
    expect(m.triggerKeywords).toEqual(['查询，检索', '普通'])
  })

  it('统计/版本/时间戳往返不归零（HIGH-1 遗留回归）', () => {
    const cfg = migrateSkill({
      id: 's1',
      name: '统计技能',
      code: 'stat-skill',
      icon: '📈',
      promptTemplate: 'x',
      category: 'query',
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'alice',
      updatedBy: 'bob',
      lastRunAt: 1_700_000_000_000,
      invocationCount7d: 12,
      successCount7d: 10,
      failureCount7d: 2,
      versions: [
        { version: 'v1.0.0', note: '初始', updatedAt: '2026-01-01T00:00:00.000Z' },
        { version: 'v1.1.0', note: '改进', updatedAt: '2026-02-01T00:00:00.000Z' }
      ]
    })
    const back = compileSkill(serializeSkill(cfg), { id: 's1' })
    // 时间戳不漂移
    expect(back.createdAt).toBe('2026-01-01T00:00:00.000Z')
    expect(back.createdBy).toBe('alice')
    expect(back.updatedBy).toBe('bob')
    // 统计不归零（模拟 runTest 后刷新列表）
    expect(back.lastRunAt).toBe(1_700_000_000_000)
    expect(back.invocationCount7d).toBe(12)
    expect(back.successCount7d).toBe(10)
    expect(back.failureCount7d).toBe(2)
    // 版本历史不塌回单条
    expect(back.versions).toHaveLength(2)
    expect(back.versions[1].version).toBe('v1.1.0')
  })

  it("status='error' 往返不被归一为 enabled/disabled（LOW 闭环）", () => {
    const cfg = migrateSkill({
      id: 'err1',
      name: '错误态技能',
      code: 'err-skill',
      icon: '❌',
      promptTemplate: 'x',
      category: 'query',
      enabled: true,
      status: 'error'
    })
    const back = compileSkill(serializeSkill(cfg), { id: 'err1' })
    // error 态被持久化保留，不因 enabled=true 被推导回 'enabled'
    expect(back.status).toBe('error')
  })
})

describe('upsertFrontMatterScalar', () => {
  const MD = ['---', 'name: 测试', 'category: query', 'enabled: true', '---', '', '正文内容'].join(
    '\n'
  )

  it('命中同名键：原地改写该行，不动其它键与正文', () => {
    const out = upsertFrontMatterScalar(MD, 'category', 'generation')
    const fm = parseFrontMatter(out.match(/^---\n([\s\S]*?)\n---/)![1])
    expect(fm.category).toBe('generation')
    expect(fm.name).toBe('测试')
    expect(out).toContain('正文内容')
  })

  it('未命中键：追加到 front-matter 末尾', () => {
    const out = upsertFrontMatterScalar(MD, 'riskLevel', 'L3')
    const fm = parseFrontMatter(out.match(/^---\n([\s\S]*?)\n---/)![1])
    expect(fm.riskLevel).toBe('L3')
    // 原有键保持
    expect(fm.category).toBe('query')
  })

  it('布尔字段改写：enabled true → false', () => {
    const out = upsertFrontMatterScalar(MD, 'enabled', 'false')
    const fm = parseFrontMatter(out.match(/^---\n([\s\S]*?)\n---/)![1])
    expect(fm.enabled).toBe(false)
  })

  it('无 front-matter：在顶部补建包裹块，正文保留', () => {
    const out = upsertFrontMatterScalar('只有正文没有 front-matter', 'category', 'cli')
    expect(out.startsWith('---\ncategory: cli\n---')).toBe(true)
    expect(out).toContain('只有正文没有 front-matter')
  })

  it('改写不影响正文里形似键名的行', () => {
    const md = ['---', 'category: query', '---', '', 'enabled: 这是正文里的字样'].join('\n')
    const out = upsertFrontMatterScalar(md, 'category', 'operation')
    expect(out).toContain('enabled: 这是正文里的字样')
    const fm = parseFrontMatter(out.match(/^---\n([\s\S]*?)\n---/)![1])
    expect(fm.category).toBe('operation')
  })
})
