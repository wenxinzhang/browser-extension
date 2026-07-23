/**
 * useSkillsAdmin.setTab 状态重置回归测试
 *
 * 覆盖 LOW-2 行为：切换来源页签时，除切页签本身外，应重置全部筛选
 * （分类/搜索/类型/风险/状态/智能体）、页码与选中项，避免残留造成空视图困惑。
 * 以内存 Map 桩替换 db 与 chrome.storage.local；memorySync 置空避免副作用。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { SkillPackage } from '../src/core/types'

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

// memorySync 有副作用（写记忆文件），测试置空
vi.mock('../src/core/memory/memorySync', () => ({
  syncSkillMemory: () => Promise.resolve()
}))

beforeEach(() => {
  mem.clear()
  pkgs.clear()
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

describe('useSkillsAdmin.setTab 重置', () => {
  it('切换页签时重置全部筛选、页码与选中项', async () => {
    const admin = (await import('../src/options/settings/skills/useSkillsAdmin')).useSkillsAdmin()
    await admin.load()

    // 先把各状态设成非初值，模拟用户在「已安装」页签做了筛选/翻页/选中
    admin.setCategory('operation')
    admin.search.value = '关键词'
    admin.typeFilter.value = 'cli'
    admin.riskFilter.value = 'high'
    admin.statusFilter.value = 'enabled'
    admin.agentFilter.value = 'planner'
    admin.page.value = 3
    admin.select('some-id')

    // 切到内置页签
    admin.setTab('builtin')

    expect(admin.activeTab.value).toBe('builtin')
    expect(admin.category.value).toBe('all')
    expect(admin.search.value).toBe('')
    expect(admin.typeFilter.value).toBe('all')
    expect(admin.riskFilter.value).toBe('all')
    expect(admin.statusFilter.value).toBe('all')
    expect(admin.agentFilter.value).toBe('all')
    expect(admin.page.value).toBe(1)
    expect(admin.selectedId.value).toBeNull()
  })

  it('切回原页签同样是干净初值（不残留上次筛选）', async () => {
    const admin = (await import('../src/options/settings/skills/useSkillsAdmin')).useSkillsAdmin()
    admin.setTab('builtin')
    admin.search.value = '内置搜索'
    admin.page.value = 2

    admin.setTab('installed')
    expect(admin.activeTab.value).toBe('installed')
    expect(admin.search.value).toBe('')
    expect(admin.page.value).toBe(1)
  })
})

