/**
 * 技能包 ZIP 打包单元测试
 *
 * 覆盖：文本/二进制文件打包、以 code 为根目录、unzip 往返内容一致。
 */
import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { zipSkillPackage } from '../src/core/skills/skillZip'
import { hydratePackageForExport } from '../src/core/skills/skillSync'
import type { SkillPackage } from '../src/core/types'

/** 造一个含文本 + 二进制文件的包 */
function makePkg(): SkillPackage {
  // 二进制内容：字节 [1,2,3,255] 的 base64
  const bin = btoa(String.fromCharCode(1, 2, 3, 255))
  return {
    code: 'demo-skill',
    source: 'installed',
    updatedAt: '2026-07-01T00:00:00.000Z',
    files: [
      { path: 'SKILL.md', content: '# 标题\n正文含中文', size: 20 },
      { path: 'meta.json', content: '{"a":1}', size: 7 },
      { path: 'assets/logo.bin', content: bin, size: 4, binary: true }
    ]
  }
}

describe('zipSkillPackage', () => {
  it('打出的 zip 以 code 为根目录，文本文件往返内容一致', () => {
    const zip = zipSkillPackage(makePkg())
    const back = unzipSync(zip)
    // 路径以 code 为根
    expect(Object.keys(back)).toContain('demo-skill/SKILL.md')
    expect(Object.keys(back)).toContain('demo-skill/meta.json')
    // 文本内容（含中文）无损
    expect(strFromU8(back['demo-skill/SKILL.md'])).toBe('# 标题\n正文含中文')
    expect(strFromU8(back['demo-skill/meta.json'])).toBe('{"a":1}')
  })

  it('二进制文件按字节还原（base64 → 原字节）', () => {
    const zip = zipSkillPackage(makePkg())
    const back = unzipSync(zip)
    const bytes = back['demo-skill/assets/logo.bin']
    expect(Array.from(bytes)).toEqual([1, 2, 3, 255])
  })

  it('code 缺失时回退 skill 根目录', () => {
    const pkg = { ...makePkg(), code: '' }
    const back = unzipSync(zipSkillPackage(pkg))
    expect(Object.keys(back).every((p) => p.startsWith('skill/'))).toBe(true)
  })
})

describe('hydratePackageForExport（HIGH：二进制 0 字节回归）', () => {
  it('无磁盘授权时，空正文的二进制文件被剔除并记入 skippedBinary（不产出 0 字节）', async () => {
    // 模拟镜像形态：二进制文件正文为空串（镜像不持有二进制正文）
    const pkg: SkillPackage = {
      code: 'demo',
      source: 'installed',
      updatedAt: '2026-07-01T00:00:00.000Z',
      files: [
        { path: 'SKILL.md', content: '# x', size: 3 },
        { path: 'assets/logo.png', content: '', size: 1234, binary: true }
      ]
    }
    // 测试环境无 File System Access（isFsAccessSupported()=false）→ 走剔除分支
    const ready = await hydratePackageForExport(pkg)
    expect(ready.skippedBinary).toContain('assets/logo.png')
    // 剔除后打包，zip 内不含该二进制文件（不产出 0 字节误导文件）
    const back = unzipSync(zipSkillPackage(ready.pkg))
    expect(Object.keys(back)).toContain('demo/SKILL.md')
    expect(Object.keys(back)).not.toContain('demo/assets/logo.png')
  })

  it('纯文本包无需补全，原样返回、skippedBinary 为空', async () => {
    const pkg: SkillPackage = {
      code: 'txt',
      source: 'installed',
      updatedAt: '2026-07-01T00:00:00.000Z',
      files: [{ path: 'SKILL.md', content: '# only text', size: 11 }]
    }
    const ready = await hydratePackageForExport(pkg)
    expect(ready.skippedBinary).toEqual([])
    expect(ready.pkg.files).toHaveLength(1)
  })
})
