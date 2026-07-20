/**
 * 任务剧本转正 —— 副作用路径集成测试（mock skillService/db）
 *
 * 覆盖 promotePending 的落库分支（纯函数测试见 playbook-promote.test.ts）：
 * - create 成功：返回技能，且先标记 confirmed 再删草稿（幂等：delete 失败也不残留可合并草稿）
 * - create 抛错：best-effort 返回 null，不触碰草稿
 * - delete 失败：仍返回已建技能，且草稿已被标记 confirmed
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PendingPlaybook, SkillConfig } from '../src/core/types'

const create = vi.fn()
const putPendingPlaybook = vi.fn()
const deletePendingPlaybook = vi.fn()

vi.mock('../src/core/skills/skillService', () => ({
  create: (patch: Partial<SkillConfig>) => create(patch)
}))
vi.mock('../src/core/store/db', () => ({
  putPendingPlaybook: (p: PendingPlaybook) => putPendingPlaybook(p),
  deletePendingPlaybook: (id: string) => deletePendingPlaybook(id)
}))

import { promotePending } from '../src/core/agent/playbook/promote'

function mk(p: Partial<PendingPlaybook> = {}): PendingPlaybook {
  return {
    id: 'p1',
    intent: '在搜索引擎检索目标内容',
    planSteps: ['打开首页', '输入关键词', '提交'],
    actionHints: [],
    keywords: ['搜索', '百度'],
    status: 'pending',
    hitCount: 3,
    createdAt: 1000,
    ...p
  }
}

describe('promotePending', () => {
  beforeEach(() => {
    create.mockReset()
    putPendingPlaybook.mockReset().mockResolvedValue(undefined)
    deletePendingPlaybook.mockReset().mockResolvedValue(undefined)
  })

  it('create 成功：返回技能，先标记 confirmed 再删草稿（顺序锁死）', async () => {
    create.mockResolvedValue({ id: 's1', name: '搜索剧本' } as SkillConfig)
    const result = await promotePending(mk())
    expect(result).toEqual({ id: 's1', name: '搜索剧本' })
    // 标记 confirmed（防孤儿草稿被再次合并）
    expect(putPendingPlaybook).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1', status: 'confirmed' })
    )
    expect(deletePendingPlaybook).toHaveBeenCalledWith('p1')
    // 顺序意图：必须先标记 confirmed 再删，否则 delete 失败会留下 pending 孤儿
    expect(putPendingPlaybook.mock.invocationCallOrder[0]).toBeLessThan(
      deletePendingPlaybook.mock.invocationCallOrder[0]
    )
  })

  it('create 抛错：best-effort 返回 null，不触碰草稿', async () => {
    create.mockRejectedValue(new Error('校验失败'))
    const result = await promotePending(mk())
    expect(result).toBeNull()
    expect(putPendingPlaybook).not.toHaveBeenCalled()
    expect(deletePendingPlaybook).not.toHaveBeenCalled()
  })

  it('delete 失败：仍返回已建技能，草稿已标记 confirmed（不会重复转正）', async () => {
    create.mockResolvedValue({ id: 's1', name: '搜索剧本' } as SkillConfig)
    deletePendingPlaybook.mockRejectedValue(new Error('IndexedDB 删除失败'))
    const result = await promotePending(mk())
    expect(result).toEqual({ id: 's1', name: '搜索剧本' })
    expect(putPendingPlaybook).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'confirmed' })
    )
  })

  it('标记 confirmed 失败也不抛错，仍继续删除并返回技能', async () => {
    create.mockResolvedValue({ id: 's1', name: '搜索剧本' } as SkillConfig)
    putPendingPlaybook.mockRejectedValue(new Error('IndexedDB 写入失败'))
    const result = await promotePending(mk())
    expect(result).toEqual({ id: 's1', name: '搜索剧本' })
    // put 失败被吞掉，delete 仍照常执行（best-effort 清理）
    expect(deletePendingPlaybook).toHaveBeenCalledWith('p1')
  })
})
