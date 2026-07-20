/**
 * 备份定时调度单元测试（scheduler）
 *
 * mock chrome.alarms（create/clear）、cloudBackup.runPush、localBackup.runDownloadBackup；
 * backupConfig 走真实实现 + 内存 Map。覆盖：
 * - toPeriodMinutes：小时/天换算、下限夹取
 * - rebuildAlarms：按 github.enabled+auth / local.dlEnabled 建或清 alarm
 * - handleAlarm：分发到 runPush / runDownloadBackup；失败不抛
 */
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest'

const mem = new Map<string, unknown>()

vi.mock('../src/core/backup/cloudBackup', () => ({
  runPush: vi.fn(() => Promise.resolve({ ok: true }))
}))
vi.mock('../src/core/backup/localBackup', () => ({
  runDownloadBackup: vi.fn(() => Promise.resolve(true))
}))

import { runPush } from '../src/core/backup/cloudBackup'
import { runDownloadBackup } from '../src/core/backup/localBackup'
import {
  toPeriodMinutes,
  rebuildAlarms,
  handleAlarm,
  schedulingChanged,
  GITHUB_ALARM,
  LOCAL_ALARM
} from '../src/core/backup/scheduler'
import type { BackupConfig } from '../src/core/backup/types'

/** 记录 alarms.create/clear 调用 */
let created: Array<{ name: string; opts: chrome.alarms.AlarmCreateInfo }> = []
let cleared: string[] = []
/** 模拟已存在的 alarm（name → 周期），用于幂等判定 */
let existingAlarms: Map<string, { periodInMinutes: number }>

/** 预置一个已存在的 alarm */
function presetAlarm(name: string, periodInMinutes: number): void {
  existingAlarms.set(name, { periodInMinutes })
}

function seed(github: Record<string, unknown> = {}, local: Record<string, unknown> = {}): void {
  mem.set('ag_backup_config', {
    github: { enabled: false, auth: null, intervalValue: 1, intervalUnit: 'day', ...github },
    local: { dlEnabled: false, dlIntervalValue: 1, dlIntervalUnit: 'day', ...local }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mem.clear()
  created = []
  cleared = []
  existingAlarms = new Map()
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (key: string) => Promise.resolve({ [key]: mem.get(key) }),
        set: (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) mem.set(k, v)
          return Promise.resolve()
        }
      }
    },
    alarms: {
      get: (name: string) => Promise.resolve(existingAlarms.get(name)),
      create: (name: string, opts: chrome.alarms.AlarmCreateInfo) => {
        created.push({ name, opts })
        if (opts.periodInMinutes) existingAlarms.set(name, { periodInMinutes: opts.periodInMinutes })
        return Promise.resolve()
      },
      clear: (name: string) => {
        cleared.push(name)
        existingAlarms.delete(name)
        return Promise.resolve(true)
      }
    }
  })
})

describe('toPeriodMinutes', () => {
  it('天/小时换算', () => {
    expect(toPeriodMinutes(1, 'day')).toBe(1440)
    expect(toPeriodMinutes(2, 'hour')).toBe(120)
  })
  it('取整并夹到下限 15', () => {
    expect(toPeriodMinutes(0, 'hour')).toBe(15)
    expect(toPeriodMinutes(1.9, 'hour')).toBe(114) // floor(114)
  })
})

describe('rebuildAlarms', () => {
  it('云端启用且已连接 → 建 GitHub alarm', async () => {
    seed({ enabled: true, auth: { kind: 'pat', token: 't', login: 'me' }, intervalValue: 2, intervalUnit: 'hour' })
    await rebuildAlarms()
    const gh = created.find((c) => c.name === GITHUB_ALARM)
    expect(gh?.opts.periodInMinutes).toBe(120)
    expect(cleared).toContain(GITHUB_ALARM) // 先清后建
  })

  it('云端启用但未连接 → 不建；无既有 alarm 时也不空调 clear', async () => {
    seed({ enabled: true, auth: null })
    await rebuildAlarms()
    expect(created.find((c) => c.name === GITHUB_ALARM)).toBeUndefined()
    expect(cleared).not.toContain(GITHUB_ALARM) // 幂等：无既有 alarm 不空调 clear
  })

  it('登录失效（原有 alarm 存在）→ 清除既有 GitHub alarm', async () => {
    presetAlarm(GITHUB_ALARM, 1440)
    seed({ enabled: true, auth: null }) // 曾连接过、现在 auth 丢失
    await rebuildAlarms()
    expect(created.find((c) => c.name === GITHUB_ALARM)).toBeUndefined()
    expect(cleared).toContain(GITHUB_ALARM)
  })

  it('本地通道 B 启用 → 建 local alarm', async () => {
    seed({}, { dlEnabled: true, dlIntervalValue: 1, dlIntervalUnit: 'day' })
    await rebuildAlarms()
    const lc = created.find((c) => c.name === LOCAL_ALARM)
    expect(lc?.opts.periodInMinutes).toBe(1440)
  })

  it('全关且无既有 alarm → 不建不清（幂等，不空调 clear）', async () => {
    seed()
    await rebuildAlarms()
    expect(created).toHaveLength(0)
    expect(cleared).toHaveLength(0)
  })

  it('全关但有既有 alarm → 清除', async () => {
    presetAlarm(GITHUB_ALARM, 1440)
    presetAlarm(LOCAL_ALARM, 1440)
    seed()
    await rebuildAlarms()
    expect(created).toHaveLength(0)
    expect(cleared).toEqual(expect.arrayContaining([GITHUB_ALARM, LOCAL_ALARM]))
  })

  it('周期未变 → 保留计时，不重排（不 clear 不 create）', async () => {
    presetAlarm(GITHUB_ALARM, 120)
    seed({ enabled: true, auth: { kind: 'pat', token: 't', login: 'me' }, intervalValue: 2, intervalUnit: 'hour' })
    await rebuildAlarms()
    expect(created.find((c) => c.name === GITHUB_ALARM)).toBeUndefined()
    expect(cleared).not.toContain(GITHUB_ALARM)
  })

  it('周期变化 → 重排（clear + create 新周期）', async () => {
    presetAlarm(GITHUB_ALARM, 60)
    seed({ enabled: true, auth: { kind: 'pat', token: 't', login: 'me' }, intervalValue: 2, intervalUnit: 'hour' })
    await rebuildAlarms()
    const gh = created.find((c) => c.name === GITHUB_ALARM)
    expect(gh?.opts.periodInMinutes).toBe(120)
    expect(cleared).toContain(GITHUB_ALARM)
  })
})

describe('schedulingChanged', () => {
  function cfg(github: Record<string, unknown> = {}, local: Record<string, unknown> = {}): BackupConfig {
    return {
      github: { enabled: false, auth: null, intervalValue: 1, intervalUnit: 'day', ...github },
      local: { dlEnabled: false, dlIntervalValue: 1, dlIntervalUnit: 'day', ...local }
    } as unknown as BackupConfig
  }

  it('仅结果字段（lastResult/lastPushAt/lastLocalAt）变化 → 视为未变', () => {
    const before = cfg({ lastResult: null, lastPushAt: null })
    const after = cfg({ lastResult: { ok: true }, lastPushAt: 123 }, { lastLocalAt: 456 })
    expect(schedulingChanged(before, after)).toBe(false)
  })

  it('启用位变化 → 视为变化', () => {
    expect(schedulingChanged(cfg({ enabled: false }), cfg({ enabled: true }))).toBe(true)
  })

  it('登录态变化 → 视为变化', () => {
    expect(schedulingChanged(cfg({ auth: null }), cfg({ auth: { kind: 'pat' } }))).toBe(true)
  })

  it('间隔变化 → 视为变化', () => {
    expect(schedulingChanged(cfg({ intervalValue: 1 }), cfg({ intervalValue: 3 }))).toBe(true)
  })

  it('本地通道 B 开关变化 → 视为变化', () => {
    expect(schedulingChanged(cfg({}, { dlEnabled: false }), cfg({}, { dlEnabled: true }))).toBe(true)
  })
})

describe('handleAlarm', () => {
  it('GitHub alarm → 调 runPush', async () => {
    await handleAlarm(GITHUB_ALARM)
    expect(runPush).toHaveBeenCalledOnce()
    expect(runDownloadBackup).not.toHaveBeenCalled()
  })

  it('local alarm → 调 runDownloadBackup', async () => {
    await handleAlarm(LOCAL_ALARM)
    expect(runDownloadBackup).toHaveBeenCalledOnce()
  })

  it('未知 alarm → 不分发', async () => {
    await handleAlarm('other')
    expect(runPush).not.toHaveBeenCalled()
    expect(runDownloadBackup).not.toHaveBeenCalled()
  })

  it('执行失败不抛（best-effort）', async () => {
    ;(runDownloadBackup as Mock).mockRejectedValue(new Error('boom'))
    await expect(handleAlarm(LOCAL_ALARM)).resolves.toBeUndefined()
  })
})
