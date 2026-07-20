/**
 * 项目配置存储单元测试（getProjects / saveProjects / getProject）
 *
 * 以内存 Map 桩替换 chrome.storage.local，验证：空态返回空数组、存取往返、
 * 单个查询命中/未命中、对象形式旧数据的数组容错。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { ProjectConfig } from '../src/core/types'

/** 内存存储桩，模拟 chrome.storage.local 的 get/set */
const mem = new Map<string, unknown>()

beforeEach(() => {
  mem.clear()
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

/** 造一个最小项目 */
function proj(id: string, source: 'local' | 'cloud' = 'cloud'): ProjectConfig {
  const now = new Date().toISOString()
  return { id, name: `项目 ${id}`, source, maxContextTokens: 8000, createdAt: now, updatedAt: now }
}

describe('projects store', () => {
  it('空态：getProjects 返回空数组', async () => {
    const { getProjects } = await import('../src/core/store/settings')
    expect(await getProjects()).toEqual([])
  })

  it('存取往返：saveProjects 后 getProjects 原样读回', async () => {
    const { getProjects, saveProjects } = await import('../src/core/store/settings')
    const list = [proj('a', 'local'), proj('b', 'cloud')]
    await saveProjects(list)
    expect(await getProjects()).toEqual(list)
  })

  it('getProject 命中返回对应项、未命中返回 null', async () => {
    const { getProject, saveProjects } = await import('../src/core/store/settings')
    await saveProjects([proj('a'), proj('b')])
    expect((await getProject('b'))?.id).toBe('b')
    expect(await getProject('missing')).toBeNull()
  })

  it('对象形式旧数据（{0:..,1:..}）被容错为数组', async () => {
    const { getProjects } = await import('../src/core/store/settings')
    mem.set('ag_projects', { 0: proj('a'), 1: proj('b') })
    const list = await getProjects()
    expect(Array.isArray(list)).toBe(true)
    expect(list.map((p) => p.id)).toEqual(['a', 'b'])
  })
})
