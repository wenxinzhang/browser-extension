/**
 * Skill 文件包镜像仓库 + 旧数据迁移器
 *
 * 镜像（IndexedDB skillPackages 库）是运行时随时可读的工作副本；磁盘为事实源（见 skillDisk）。
 * 本模块负责：
 *   - 读取镜像并编译为运行时 SkillConfig（listConfigs）
 *   - 把编辑/导入产生的 SkillConfig 写入镜像（putConfig）
 *   - 一次性迁移旧 ag_skills（含内置/种子/自定义）→ 镜像（ensureMigrated，幂等/可回滚）
 */
import type { SkillConfig, SkillPackage } from '../types'
import {
  listSkillPackages,
  getSkillPackage,
  putSkillPackage,
  deleteSkillPackage,
  bulkPutSkillPackages
} from '../store/db'
import { getSkills, migrateSkill } from '../store/settings'
import { builtinSkills } from './builtin'
import { buildSeedSkills } from './seed'
import { compileSkill, serializeSkill } from './skillPackage'

/** 迁移完成标记键（存 chrome.storage.local） */
const MIRROR_MIGRATED_KEY = 'ag_skills_mirror_migrated'
/** 旧数据备份键（回滚兜底，保留原始 ag_skills 快照） */
const MIRROR_BACKUP_KEY = 'ag_skills_premirror_backup'

/** 读迁移标记 */
async function isMigrated(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get(MIRROR_MIGRATED_KEY)
    return r[MIRROR_MIGRATED_KEY] === true
  } catch {
    return false
  }
}

/** 内置技能编译为只读文件包 */
function builtinPackages(): SkillPackage[] {
  return builtinSkills.map((s) => {
    const cfg = migrateSkill({ ...s, builtin: true })
    return serializeSkill(cfg)
  })
}

/** 迁移在途 Promise（并发守卫，仅迁移一次） */
let migratingInFlight: Promise<void> | null = null

/**
 * 一次性迁移：旧 ag_skills（自定义/种子）+ 内置 → 镜像文件包。幂等、可回滚。
 *
 * 迁移前把原始 ag_skills 快照存入备份键；迁移后打标记。已迁移则直接返回。
 * 内置技能每次都刷新写入（只读、无用户数据，保证内置更新能同步到镜像）。
 */
export async function ensureMigrated(): Promise<void> {
  if (await isMigrated()) {
    // 内置技能仍需保证在镜像中（幂等刷新，覆盖旧内置定义）
    await bulkPutSkillPackages(builtinPackages()).catch(() => undefined)
    return
  }
  if (migratingInFlight) return migratingInFlight
  migratingInFlight = (async () => {
    // 二次确认，避免并发期间已被迁移
    if (await isMigrated()) return
    // getSkills 会触发种子注入逻辑吗？不会——种子注入在 skillService.ensureSeeded；
    // 此处只读现有自定义技能（含此前已注入的种子），内置单独补。
    const custom = await getSkills()
    // 备份原始快照（回滚兜底）
    try {
      await chrome.storage.local.set({ [MIRROR_BACKUP_KEY]: custom })
    } catch {
      // 备份失败不阻断迁移（迁移本身不删除 ag_skills，原数据仍在）
    }
    const pkgs = [
      ...builtinPackages(),
      ...custom.map((cfg) => serializeSkill(cfg))
    ]
    await bulkPutSkillPackages(pkgs)
    // 继承旧 seeded 标记：老用户曾注入演示种子后手动删光（ag_skills=[]、旧标记=true），
    // 若不继承，升级后 listPackages 会因 hasCustom=false 重新注入种子，把用户特意删掉的技能复活。
    try {
      const r = await chrome.storage.local.get('ag_skills_seeded')
      if (r['ag_skills_seeded'] === true) {
        await chrome.storage.local.set({ [MIRROR_SEEDED_KEY]: true })
      }
    } catch {
      // 标记继承失败不阻断迁移
    }
    await chrome.storage.local.set({ [MIRROR_MIGRATED_KEY]: true })
  })()
  try {
    await migratingInFlight
  } finally {
    migratingInFlight = null
  }
}

/**
 * 列出全部技能文件包镜像（已确保迁移）。
 * 若镜像为空（迁移后仍无自定义技能），注入演示种子的文件包。
 */
export async function listPackages(): Promise<SkillPackage[]> {
  await ensureMigrated()
  let pkgs = await listSkillPackages()
  // 镜像里没有任何非内置技能 → 注入种子（对齐旧 ensureSeeded 行为）
  const hasCustom = pkgs.some((p) => p.source !== 'builtin')
  if (!hasCustom && !(await hasSeededMirror())) {
    const seeds = buildSeedSkills(Date.now()).map((cfg) => serializeSkill(cfg))
    await bulkPutSkillPackages(seeds)
    await markSeededMirror()
    pkgs = await listSkillPackages()
  }
  return pkgs
}

/** 内置技能定义顺序索引（保持 builtinSkills 原始编排，而非 code 字母序） */
const BUILTIN_ORDER = new Map(builtinSkills.map((s, i) => [s.id, i]))

/** 列出全部技能编译产物（运行时 SkillConfig，内置在前且保持定义顺序） */
export async function listConfigs(): Promise<SkillConfig[]> {
  const pkgs = await listPackages()
  const configs = pkgs.map((p) => compileSkill(p, { id: p.id }))
  // 内置在前（按 builtinSkills 定义顺序），自定义在后（对齐旧 list() 顺序，避免 UX 回归）
  return configs.sort((a, b) => {
    if (a.builtin !== b.builtin) return Number(b.builtin) - Number(a.builtin)
    if (a.builtin && b.builtin) {
      return (BUILTIN_ORDER.get(a.id) ?? 0) - (BUILTIN_ORDER.get(b.id) ?? 0)
    }
    return 0
  })
}

/**
 * 写入/更新一个技能（编辑保存、导入）——序列化为包并落镜像。
 * @param cfg 运行时配置
 * @param base 序列化基底包（保留其附属文件）。改 code 时传入【旧 code】的包，
 *             避免按新 code 取不到既有包导致 references/scripts 丢失。缺省按 cfg.code 取。
 */
export async function putConfig(cfg: SkillConfig, base?: SkillPackage): Promise<SkillPackage> {
  const existing = base ?? (await getSkillPackage(cfg.code))
  const pkg = serializeSkill(cfg, existing)
  await putSkillPackage(pkg)
  return pkg
}

/** 直接写入一个文件包（编辑抽屉整包保存、ZIP/HUB 导入） */
export async function putPackage(pkg: SkillPackage): Promise<void> {
  await putSkillPackage(pkg)
}

/** 按 code 取一个文件包 */
export async function getPackage(code: string): Promise<SkillPackage | undefined> {
  return getSkillPackage(code)
}

/** 删除一个技能文件包 */
export async function removePackage(code: string): Promise<void> {
  await deleteSkillPackage(code)
}

/** 种子注入标记（镜像版，与旧 ag_skills_seeded 隔离） */
const MIRROR_SEEDED_KEY = 'ag_skills_mirror_seeded'
async function hasSeededMirror(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get(MIRROR_SEEDED_KEY)
    return r[MIRROR_SEEDED_KEY] === true
  } catch {
    return false
  }
}
async function markSeededMirror(): Promise<void> {
  try {
    await chrome.storage.local.set({ [MIRROR_SEEDED_KEY]: true })
  } catch {
    // 标记失败不致命：下次仍可能重复注入，但 code 唯一性由上层保证
  }
}
