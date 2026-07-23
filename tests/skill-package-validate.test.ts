/**
 * skillService 文件包纯函数单元测试
 *
 * 覆盖编辑抽屉依赖的两个纯函数：
 * - validatePackage：SKILL.md 存在 / front-matter 必填 name·code / code 一致 / 路径唯一
 * - buildScaffoldPackage：新建脚手架含合法 front-matter，且自身通过校验
 */
import { describe, it, expect } from 'vitest'
import { validatePackage, buildScaffoldPackage } from '../src/core/skills/skillService'
import { SKILL_MD } from '../src/core/skills/skillPackage'
import type { SkillPackage } from '../src/core/types'

function pkg(files: { path: string; content: string }[], code = 'demo'): SkillPackage {
  return {
    code,
    files: files.map((f) => ({ ...f, size: f.content.length })),
    source: 'installed',
    updatedAt: new Date().toISOString()
  }
}

const GOOD_MD = ['---', 'name: 演示', 'code: demo', '---', '', '正文'].join('\n')

describe('validatePackage', () => {
  it('合法包：SKILL.md 齐全、name/code 到位、code 一致 → valid', () => {
    const v = validatePackage(pkg([{ path: SKILL_MD, content: GOOD_MD }]))
    expect(v.valid).toBe(true)
    expect(v.errors).toHaveLength(0)
  })

  it('缺少 SKILL.md → 报错', () => {
    const v = validatePackage(pkg([{ path: 'references/x.md', content: '# x' }]))
    expect(v.valid).toBe(false)
    expect(v.errors.some((e) => e.includes('SKILL.md'))).toBe(true)
  })

  it('front-matter 缺 name → 报错', () => {
    const md = ['---', 'code: demo', '---', '', '正文'].join('\n')
    const v = validatePackage(pkg([{ path: SKILL_MD, content: md }]))
    expect(v.valid).toBe(false)
    expect(v.errors.some((e) => e.includes('name'))).toBe(true)
  })

  it('front-matter.code 与包 code 不一致 → 报错', () => {
    const v = validatePackage(pkg([{ path: SKILL_MD, content: GOOD_MD }], 'other-code'))
    expect(v.valid).toBe(false)
    expect(v.errors.some((e) => e.includes('不一致'))).toBe(true)
  })

  it('路径重复（大小写不敏感）→ 报错', () => {
    const v = validatePackage(
      pkg([
        { path: SKILL_MD, content: GOOD_MD },
        { path: 'refs/A.md', content: '1' },
        { path: 'refs/a.md', content: '2' }
      ])
    )
    expect(v.valid).toBe(false)
    expect(v.errors.some((e) => e.includes('重复'))).toBe(true)
  })
})

describe('buildScaffoldPackage', () => {
  it('生成含合法 front-matter 的骨架，且自身通过校验', () => {
    const p = buildScaffoldPackage()
    expect(p.files.some((f) => f.path === SKILL_MD)).toBe(true)
    expect(p.id).toBeTruthy()
    expect(validatePackage(p).valid).toBe(true)
  })
})
