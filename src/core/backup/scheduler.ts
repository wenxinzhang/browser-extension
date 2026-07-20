/**
 * 备份定时调度 —— chrome.alarms 注册/重建与触发分发
 *
 * 两个周期 alarm：ag-backup-github（云端定时推送）、ag-backup-local（本地 downloads 定时写）。
 * 由 service-worker 在启动时与 ag_backup_config 变更时调 rebuildAlarms 重建；onAlarm 调 handleAlarm。
 * 通道 A（文件系统访问）无法在 SW 写盘，故后台定时只覆盖云端与通道 B（见文档 §6.2）。
 */
import { getBackupConfig } from './backupConfig'
import { runPush } from './cloudBackup'
import { runDownloadBackup } from './localBackup'
import type { BackupConfig, IntervalUnit } from './types'

/** alarm 名称 */
export const GITHUB_ALARM = 'ag-backup-github'
export const LOCAL_ALARM = 'ag-backup-local'

/** 周期下限（分钟）：防滥用 chrome.alarms，也贴合“备份类文件改动不频繁”的语义 */
const MIN_PERIOD_MINUTES = 15

/**
 * 间隔（数值 + 单位）换算为分钟，并夹到下限。
 * @param value 数值
 * @param unit 单位
 */
export function toPeriodMinutes(value: number, unit: IntervalUnit): number {
  const per = unit === 'hour' ? 60 : 60 * 24
  const minutes = Math.floor((Number.isFinite(value) ? value : 1) * per)
  return Math.max(MIN_PERIOD_MINUTES, minutes)
}

/**
 * 幂等地确保某 alarm 处于目标状态：
 * - period=null：清除（关闭/缺前置条件）
 * - period 值：仅当不存在或周期变化时才 clear+create；已存在且周期一致则**保留**，不重排。
 *
 * 关键：chrome.alarms.create 同名会替换并按 delayInMinutes 重排下次触发时间。若每次调用都
 * 无条件重建，则频繁的 SW 冷启动 / 备份结果写回（触发 storage.onChanged）会不断把下次触发
 * 推后一个周期，导致 alarm（尤其周期较长者）永不触发——静默失效。故此处必须幂等。
 * @param name alarm 名
 * @param period 目标周期（分钟）；null 表示应清除
 */
async function ensureAlarm(name: string, period: number | null): Promise<void> {
  const existing = await chrome.alarms.get(name)
  if (period === null) {
    if (existing) await chrome.alarms.clear(name)
    return
  }
  if (existing && existing.periodInMinutes === period) return // 周期未变：保留现有计时，勿重排
  await chrome.alarms.clear(name)
  await chrome.alarms.create(name, { periodInMinutes: period, delayInMinutes: period })
}

/**
 * 依据当前配置幂等重建两个 alarm。
 * - 云端：github.enabled 且已连接（auth 非空）才建
 * - 本地：local.dlEnabled 才建（通道 B）
 * 已存在且周期一致的 alarm 保留计时不重排（见 ensureAlarm）。
 */
export async function rebuildAlarms(): Promise<void> {
  const cfg = await getBackupConfig()
  const githubPeriod =
    cfg.github.enabled && cfg.github.auth
      ? toPeriodMinutes(cfg.github.intervalValue, cfg.github.intervalUnit)
      : null
  const localPeriod = cfg.local.dlEnabled
    ? toPeriodMinutes(cfg.local.dlIntervalValue, cfg.local.dlIntervalUnit)
    : null
  await ensureAlarm(GITHUB_ALARM, githubPeriod)
  await ensureAlarm(LOCAL_ALARM, localPeriod)
}

/**
 * 判断两份配置的「调度相关字段」是否变化（决定 storage.onChanged 是否需重建 alarms）。
 * 仅关注启用位、鉴权有无、间隔；忽略 lastResult/lastPushAt/lastLocalAt 等结果字段——
 * 后者由备份执行本身写回，若也触发重建会把计时不断重置（见 ensureAlarm 说明）。
 * @param before 旧配置
 * @param after 新配置
 */
export function schedulingChanged(
  before: BackupConfig | undefined,
  after: BackupConfig | undefined
): boolean {
  const fp = (c: BackupConfig | undefined): string => {
    const g = c?.github
    const l = c?.local
    return [
      g?.enabled ? 1 : 0,
      g?.auth ? 1 : 0,
      g?.intervalValue ?? '',
      g?.intervalUnit ?? '',
      l?.dlEnabled ? 1 : 0,
      l?.dlIntervalValue ?? '',
      l?.dlIntervalUnit ?? ''
    ].join('|')
  }
  return fp(before) !== fp(after)
}

/**
 * 处理一次 alarm 触发：按名分发到云端推送 / 本地下载。
 * best-effort：失败不抛（云端 runPush 内部已落 lastResult；本地失败仅告警）。
 * @param name alarm.name
 */
export async function handleAlarm(name: string): Promise<void> {
  try {
    if (name === GITHUB_ALARM) {
      await runPush()
    } else if (name === LOCAL_ALARM) {
      await runDownloadBackup()
    }
  } catch (e) {
    console.warn('[AG] 定时备份失败', name, e)
  }
}
