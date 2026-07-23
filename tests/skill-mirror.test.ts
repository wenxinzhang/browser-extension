/**
 * Skill 镜像仓库 + skillService 集成测试（文件包模型）
 *
 * 覆盖：
 * - ensureMigrated：旧 ag_skills → 镜像文件包，内置技能入镜像
 * - list：内置在前、编译产物保留运行时字段
 * - create/update/remove：写镜像并回写 ag_skills（syncLegacy 零回归）
 * - update 改 code：删旧包写新包，唯一性校验
 * 以内存 Map 桩替换 db（skillPackages 仓库）与 chrome.storage.local。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { SkillPackage, SkillConfig } from '../src/core/types'

const mem = new Map<string, unknown>()
const pkgs = new Map<string, SkillPackage>()

vi.mock('../src/core/store/db', () => ({
  listSkillPackages: () => Promise.resolve([...pkgs.values()]),
  getSkillPackage: (code: string) => Promise.resolve(pkgs.get(code)),
  putSkillPackage: (p: SkillPackage) => {
    pkgs.set(p.code, p)
    return Promise.resolve()
  },
  deleteSkillPackage: (code: string) => {
    pkgs.delete(code)
    return Promise.resolve()
  },
  bulkPutSkillPackages: (arr: SkillPackage[]) => {
    for (const p of arr) pkgs.set(p.code, p)
    return Promise.resolve()
  },
  putSkillLog: () => Promise.resolve(),
  listSkillLogs: () => Promise.resolve([]),
  deleteSkillLogs: () => Promise.resolve()
}))

beforeEach(() => {
  mem.clear()
  pkgs.clear()
  // 标记种子已注入，避免测试触发演示种子（专注验证迁移/CRUD）
  mem.set('ag_skills_mirror_seeded', true)
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: mem.get(key) }),
        set: (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) mem.set(k, v)
          return Promise.resolve()
        }
      }
    }
  })
})

async function svc() {
  return import('../src/core/skills/skillService')
}

describe('ensureMigrated + list', () => {
  it('迁移后内置技能进镜像，list 内置在前且保留运行时字段', async () => {
    const { list } = await svc()
    const all = await list()
    // 至少含 4 条内置
    const builtins = all.filter((s) => s.builtin)
    expect(builtins.length).toBeGreaterThanOrEqual(4)
    // 内置排在最前
    expect(all[0].builtin).toBe(true)
    // 运行时关键字段存在
    const summarize = all.find((s) => s.id === 'builtin-summarize')
    expect(summarize).toBeTruthy()
    expect(summarize!.promptTemplate).toContain('总结')
    expect(summarize!.context).toBe('page')
  })
})

describe('create / update / remove（写镜像 + 回写 ag_skills）', () => {
  it('create 落镜像并回写 ag_skills（非内置）', async () => {
    const { create, list } = await svc()
    const created = await create({
      name: '数据导出',
      code: 'data-export',
      icon: '📊',
      promptTemplate: '导出数据',
      category: 'operation'
    })
    expect(created.id).toBeTruthy()
    // 镜像里有该包
    expect(pkgs.has('data-export')).toBe(true)
    // 回写 ag_skills（侧边栏读取源）含该技能，且不含内置
    const legacy = mem.get('ag_skills') as SkillConfig[]
    expect(legacy.some((s) => s.code === 'data-export')).toBe(true)
    expect(legacy.every((s) => !s.builtin)).toBe(true)
    // list 能读到
    expect((await list()).some((s) => s.code === 'data-export')).toBe(true)
  })

  it('code 重复报错', async () => {
    const { create } = await svc()
    await create({ name: 'A', code: 'dup', promptTemplate: 'x' })
    await expect(create({ name: 'B', code: 'dup', promptTemplate: 'y' })).rejects.toThrow(/已存在/)
  })

  it('update 改 code：删旧包写新包，运行时字段保留', async () => {
    const { create, update, list } = await svc()
    const c = await create({ name: '导出', code: 'exp', promptTemplate: '导出', category: 'operation' })
    const updated = await update(c.id, { code: 'export-v2', name: '导出V2' })
    expect(updated.code).toBe('export-v2')
    expect(pkgs.has('exp')).toBe(false)
    expect(pkgs.has('export-v2')).toBe(true)
    const back = (await list()).find((s) => s.id === c.id)
    expect(back?.code).toBe('export-v2')
    expect(back?.name).toBe('导出V2')
    expect(back?.promptTemplate).toBe('导出')
  })

  it('update 改 code 撞已有 code 报错', async () => {
    const { create, update } = await svc()
    await create({ name: 'A', code: 'aaa', promptTemplate: 'x' })
    const b = await create({ name: 'B', code: 'bbb', promptTemplate: 'y' })
    await expect(update(b.id, { code: 'aaa' })).rejects.toThrow(/已存在/)
  })

  it('update 改 code 保留附属文件、不残留旧包（HIGH-2 回归）', async () => {
    const { create, update } = await svc()
    const c = await create({ name: '带附件', code: 'with-ref', promptTemplate: 'x' })
    // 往旧 code 的包里塞一个附属文件（模拟 references/scripts）
    const pkg = pkgs.get('with-ref')!
    pkg.files.push({ path: 'references/api.md', content: '# API', size: 5 })
    pkgs.set('with-ref', pkg)
    // 改 code
    await update(c.id, { code: 'renamed-ref' })
    // 旧包不残留（否则 listConfigs 会编译出重复技能）
    expect(pkgs.has('with-ref')).toBe(false)
    // 新包保留附属文件
    const renamed = pkgs.get('renamed-ref')!
    expect(renamed.files.some((f) => f.path === 'references/api.md')).toBe(true)
  })

  it('remove 删除镜像包并回写 ag_skills', async () => {
    const { create, remove, list } = await svc()
    const c = await create({ name: '临时', code: 'temp', promptTemplate: 'x' })
    await remove(c.id)
    expect(pkgs.has('temp')).toBe(false)
    expect((await list()).some((s) => s.code === 'temp')).toBe(false)
  })

  it('内置技能不可删除/修改', async () => {
    const { update, remove } = await svc()
    await expect(update('builtin-summarize', { name: 'x' })).rejects.toThrow(/内置/)
    await expect(remove('builtin-summarize')).rejects.toThrow(/内置/)
  })
})
