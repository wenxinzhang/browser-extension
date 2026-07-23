/**
 * Skill 磁盘 ⇄ 镜像 同步编排
 *
 * 双通道模型：磁盘为事实源，IndexedDB 镜像为运行时随时可读的工作副本。
 * - syncFromDisk：选项页加载时，若目录已授权则扫描磁盘刷新镜像（磁盘为准）
 * - writePackageNow：保存后把包写盘；未授权/未配目录则进待同步队列
 * - flushPending：目录恢复授权后补写队列
 * 仅文档上下文调用（SW 无 FS API，只读镜像）。
 */
import type { SkillPackage } from '../types'
import { listSkillPackages, putSkillPackage } from '../store/db'
import {
  ensureSkillsDir,
  hasSkillsDirectory,
  scanSkillsDir,
  writePackageToDisk,
  removePackageFromDisk,
  readBinaryFileAsBase64,
  isFsAccessSupported
} from './skillDisk'

/** 待同步磁盘写队列键（存待写 code，目录恢复授权后补写） */
const PENDING_WRITES_KEY = 'ag_skills_disk_pending'
/** 待删除磁盘目录队列键 */
const PENDING_DELETES_KEY = 'ag_skills_disk_pending_del'

/** 读一个字符串数组队列 */
async function readQueue(key: string): Promise<string[]> {
  try {
    const r = await chrome.storage.local.get(key)
    const v = r[key]
    return Array.isArray(v) ? (v as string[]) : []
  } catch {
    return []
  }
}

/** 写一个字符串数组队列（去重） */
async function writeQueue(key: string, codes: string[]): Promise<void> {
  try {
    await chrome.storage.local.set({ [key]: [...new Set(codes)] })
  } catch {
    // 队列持久化失败不致命：本次同步仍已尝试，仅丢失重试机会
  }
}

/**
 * 互斥入队一个 code：加入 target 队列，同时从 opposite 队列移除该 code。
 *
 * 保证同一 code 永不同时存在于写/删两个队列，表达「用户最后一次意图」——
 * 先删后重建则最终在写队列、先写后删则最终在删队列，flushPending 不再交叉误删。
 * @param targetKey 目标队列键
 * @param oppositeKey 互斥的另一队列键
 * @param code 技能标识
 */
async function enqueue(targetKey: string, oppositeKey: string, code: string): Promise<void> {
  const [target, opposite] = await Promise.all([readQueue(targetKey), readQueue(oppositeKey)])
  await Promise.all([
    target.includes(code) ? Promise.resolve() : writeQueue(targetKey, [...target, code]),
    opposite.includes(code) ? writeQueue(oppositeKey, opposite.filter((c) => c !== code)) : Promise.resolve()
  ])
}

/** 从两个队列中移除某 code（写成功/删成功后清理） */
async function dequeueBoth(code: string): Promise<void> {
  const [w, d] = await Promise.all([readQueue(PENDING_WRITES_KEY), readQueue(PENDING_DELETES_KEY)])
  await Promise.all([
    writeQueue(PENDING_WRITES_KEY, w.filter((c) => c !== code)),
    writeQueue(PENDING_DELETES_KEY, d.filter((c) => c !== code))
  ])
}

/**
 * 保存后把包写入磁盘；未授权/未配目录/不支持则进待同步队列（非交互不弹窗）。
 * @param pkg 技能包
 * @param interactive 允许弹窗申请授权（用户手势中调用传 true）
 * @returns 是否已成功写盘（false=已入队待补写）
 */
export async function writePackageNow(pkg: SkillPackage, interactive = false): Promise<boolean> {
  // 内置技能不落盘
  if (pkg.source === 'builtin') return true
  if (!isFsAccessSupported() || !(await hasSkillsDirectory())) {
    await enqueue(PENDING_WRITES_KEY, PENDING_DELETES_KEY, pkg.code)
    return false
  }
  const dir = await ensureSkillsDir(interactive)
  if (!dir) {
    await enqueue(PENDING_WRITES_KEY, PENDING_DELETES_KEY, pkg.code)
    return false
  }
  try {
    await writePackageToDisk(dir, pkg)
    await dequeueBoth(pkg.code)
    return true
  } catch {
    await enqueue(PENDING_WRITES_KEY, PENDING_DELETES_KEY, pkg.code)
    return false
  }
}

/**
 * 删除后从磁盘移除包目录；未授权则进待删除队列。
 * @param code 技能标识
 * @param interactive 允许弹窗申请授权
 */
export async function removePackageNow(code: string, interactive = false): Promise<boolean> {
  if (!isFsAccessSupported() || !(await hasSkillsDirectory())) {
    await enqueue(PENDING_DELETES_KEY, PENDING_WRITES_KEY, code)
    return false
  }
  const dir = await ensureSkillsDir(interactive)
  if (!dir) {
    await enqueue(PENDING_DELETES_KEY, PENDING_WRITES_KEY, code)
    return false
  }
  try {
    await removePackageFromDisk(dir, code)
    await dequeueBoth(code)
    return true
  } catch {
    await enqueue(PENDING_DELETES_KEY, PENDING_WRITES_KEY, code)
    return false
  }
}

/**
 * 从磁盘扫描刷新镜像（磁盘为事实源）。仅在目录已授权时执行。
 *
 * 磁盘上存在的技能包 upsert 进镜像（覆盖同 code 的镜像副本）；
 * 不触碰内置技能与磁盘上不存在的镜像项（避免误删未落盘的技能）。
 * @param interactive 允许弹窗申请授权
 * @returns 同步的技能包数量；目录不可用返回 -1
 */
export async function syncFromDisk(interactive = false): Promise<number> {
  if (!isFsAccessSupported() || !(await hasSkillsDirectory())) return -1
  const dir = await ensureSkillsDir(interactive)
  if (!dir) return -1
  const diskPkgs = await scanSkillsDir(dir)
  // 循环前拉一次镜像建 Map（O(1) 查），避免每个包全表扫描造成 O(n²)
  const mirror = new Map((await listSkillPackages()).map((m) => [m.code, m]))
  for (const p of diskPkgs) {
    // 保留镜像中已有的稳定 id 与 hub 元信息（磁盘不持有这些）
    const existing = mirror.get(p.code)
    await putSkillPackage({
      ...p,
      id: existing?.id,
      source: existing?.source ?? p.source,
      remoteVersion: existing?.remoteVersion,
      hubRef: existing?.hubRef
    })
  }
  return diskPkgs.length
}

/**
 * 补写待同步队列：目录恢复授权后，把待写包落盘、待删目录移除。
 * @param interactive 允许弹窗申请授权
 * @returns { written, deleted } 实际处理数量
 */
export async function flushPending(interactive = false): Promise<{ written: number; deleted: number }> {
  if (!isFsAccessSupported() || !(await hasSkillsDirectory())) return { written: 0, deleted: 0 }
  const dir = await ensureSkillsDir(interactive)
  if (!dir) return { written: 0, deleted: 0 }

  let written = 0
  let deleted = 0

  const [writes, deletes] = await Promise.all([
    readQueue(PENDING_WRITES_KEY),
    readQueue(PENDING_DELETES_KEY)
  ])

  if (writes.length) {
    const all = await listSkillPackages()
    for (const code of writes) {
      const pkg = all.find((p) => p.code === code)
      if (!pkg) {
        // 镜像里已无此包（可能又被删了）：直接出队
        await dequeueBoth(code)
        continue
      }
      try {
        await writePackageToDisk(dir, pkg)
        await dequeueBoth(code)
        written++
      } catch {
        // 单条失败保留在队列，下次再试
      }
    }
  }

  for (const code of deletes) {
    try {
      await removePackageFromDisk(dir, code)
      await dequeueBoth(code)
      deleted++
    } catch {
      // 保留待重试
    }
  }

  return { written, deleted }
}

/** 是否存在待同步项（UI 展示「有未落盘改动」用） */
export async function hasPendingSync(): Promise<boolean> {
  const [w, d] = await Promise.all([readQueue(PENDING_WRITES_KEY), readQueue(PENDING_DELETES_KEY)])
  return w.length > 0 || d.length > 0
}

/** 导出准备结果：补全二进制正文后的包 + 因无法读盘而跳过的二进制文件路径 */
export interface ExportReadyPackage {
  pkg: SkillPackage
  /** 无法从磁盘读回正文、导出时被剔除的二进制文件路径（供 UI 告知用户） */
  skippedBinary: string[]
}

/**
 * 为导出补全二进制文件正文。
 *
 * 镜像只存二进制文件的路径与大小、正文为空串；直接打包会得到 0 字节文件（静默数据丢失）。
 * 此函数在导出前尝试从磁盘读回真实字节（base64）；无授权/文件缺失的二进制文件被剔除，
 * 其路径记入 skippedBinary，由调用方明确告知用户，绝不产出误导性的 0 字节文件。
 * 纯文本技能（无二进制文件）不受影响，直接原样返回。
 * @param pkg 镜像取得的技能包
 */
export async function hydratePackageForExport(pkg: SkillPackage): Promise<ExportReadyPackage> {
  // 需要补正文的二进制文件（binary 且 content 为空）
  const emptyBinary = pkg.files.filter((f) => f.binary && !f.content)
  if (!emptyBinary.length) return { pkg, skippedBinary: [] }

  // 尝试取磁盘句柄（非交互：不弹窗，避免导出时打断）；取不到则全部跳过
  const dir =
    isFsAccessSupported() && (await hasSkillsDirectory()) ? await ensureSkillsDir(false) : null

  const skippedBinary: string[] = []
  const files = await Promise.all(
    pkg.files.map(async (f) => {
      if (!(f.binary && !f.content)) return f
      const b64 = dir ? await readBinaryFileAsBase64(dir, pkg.code, f.path) : null
      if (b64 == null) {
        skippedBinary.push(f.path)
        return null // 剔除，不产出 0 字节文件
      }
      return { ...f, content: b64 }
    })
  )
  return {
    pkg: { ...pkg, files: files.filter((f): f is NonNullable<typeof f> => f !== null) },
    skippedBinary
  }
}
