/**
 * 技能包 ZIP 导入单元测试
 *
 * 覆盖 skillZipImport.parseSkillZip：与 zipSkillPackage（导出）往返一致、
 * 剥根目录、二进制 base64 还原、缺 SKILL.md / 缺 code 报错。
 */
import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { zipSkillPackage } from '../src/core/skills/skillZip'
import { parseSkillZip, SkillZipImportError } from '../src/core/skills/skillZipImport'
import type { SkillPackage } from '../src/core/types'

/** 构造一个含 SKILL.md（+可选附件）的技能包 */
function makePkg(code: string): SkillPackage {
  const md = [
    '---',
    'name: 测试技能',
    `code: ${code}`,
    'icon: ⚡',
    'description: 用于导入往返测试',
    'category: query',
    'riskLevel: L0',
    'version: v1.0.0',
    'context: none',
    'enabled: true',
    '---',
    '',
    '# 测试技能',
    ''
  ].join('\n')
  return {
    code,
    files: [
      { path: 'SKILL.md', content: md, size: md.length },
      { path: 'references/api.md', content: '# API\n参考文档', size: 12 }
    ],
    source: 'installed',
    updatedAt: new Date().toISOString()
  }
}

describe('parseSkillZip', () => {
  it('与 zipSkillPackage 导出往返一致（code / 文件数 / 内容）', () => {
    const pkg = makePkg('roundtrip-skill')
    const bytes = zipSkillPackage(pkg)
    const parsed = parseSkillZip(bytes)

    expect(parsed.code).toBe('roundtrip-skill')
    expect(parsed.source).toBe('imported')
    expect(parsed.files.length).toBe(2)
    const md = parsed.files.find((f) => f.path === 'SKILL.md')
    expect(md?.content).toContain('code: roundtrip-skill')
    const ref = parsed.files.find((f) => f.path === 'references/api.md')
    expect(ref?.content).toBe('# API\n参考文档')
  })

  it('剥掉统一根目录，返回包内相对路径', () => {
    const pkg = makePkg('deep-skill')
    const parsed = parseSkillZip(zipSkillPackage(pkg))
    // 不应残留 'deep-skill/' 前缀
    expect(parsed.files.every((f) => !f.path.startsWith('deep-skill/'))).toBe(true)
    expect(parsed.files.some((f) => f.path === 'SKILL.md')).toBe(true)
  })

  it('二进制文件按 base64 还原并标记 binary', () => {
    const raw = new Uint8Array([0, 1, 2, 250, 255, 128])
    const md = ['---', 'name: 图标技能', 'code: bin-skill', '---', ''].join('\n')
    const zip = zipSync({
      'bin-skill/SKILL.md': strToU8(md),
      'bin-skill/assets/logo.png': raw
    })
    const parsed = parseSkillZip(zip)
    const png = parsed.files.find((f) => f.path === 'assets/logo.png')
    expect(png?.binary).toBe(true)
    // base64 解码后应与原字节一致
    const decoded = Uint8Array.from(atob(png!.content), (c) => c.charCodeAt(0))
    expect(Array.from(decoded)).toEqual(Array.from(raw))
  })

  it('缺少 SKILL.md 抛错', () => {
    const zip = zipSync({ 'x/readme.md': strToU8('no skill md here') })
    expect(() => parseSkillZip(zip)).toThrow(SkillZipImportError)
  })

  it('外部包缺 code 时由 name 派生 slug 并回写进 SKILL.md', () => {
    // 标准 Agent Skill 风格：只有 name，无本 app 特有的 code
    const md = ['---', 'name: Web Summarizer', 'description: 摘要', '---', '正文'].join('\n')
    const zip = zipSync({ 'web-summarizer/SKILL.md': strToU8(md) })
    const parsed = parseSkillZip(zip)
    expect(parsed.code).toBe('web-summarizer')
    // 回写后 SKILL.md 应含 code 字段，且与 pkg.code 一致（满足 validatePackage）
    const skillMd = parsed.files.find((f) => f.path === 'SKILL.md')
    expect(skillMd?.content).toContain('code: web-summarizer')
  })

  it('缺 code 且缺 name 时由根目录名派生 slug', () => {
    const md = ['---', 'description: 无名无标识', '---', ''].join('\n')
    const zip = zipSync({ 'my-tool/SKILL.md': strToU8(md) })
    const parsed = parseSkillZip(zip)
    expect(parsed.code).toBe('my-tool')
  })

  it('中文 name 降解为空时退回英文根目录名（不产生随机 slug）', () => {
    const md = ['---', 'name: 网页摘要', 'description: 摘要', '---', ''].join('\n')
    const zip = zipSync({ 'web-summarizer/SKILL.md': strToU8(md) })
    const parsed = parseSkillZip(zip)
    expect(parsed.code).toBe('web-summarizer')
  })

  it('中文 name 且根目录名也不可用时回退随机 skill- slug', () => {
    const md = ['---', 'name: 网页摘要', '---', ''].join('\n')
    // 无子目录（根即 SKILL.md），rootDir 为空
    const zip = zipSync({ 'SKILL.md': strToU8(md) })
    const parsed = parseSkillZip(zip)
    expect(parsed.code).toMatch(/^skill-[0-9a-f]{8}$/)
  })

  it('空 zip 抛错', () => {
    const zip = zipSync({})
    expect(() => parseSkillZip(zip)).toThrow(SkillZipImportError)
  })
})
