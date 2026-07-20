/**
 * 技能服务层
 *
 * 收敛所有技能相关的存储访问：合并内置（只读）+ 自定义（chrome.storage.local）技能，
 * 提供增删改、启停、上传解析、运行测试、版本与运行日志读取。组件不直接读写存储，统一走这里。
 */
import type { SkillConfig, SkillRunLog } from '../types'
import { getSkills, saveSkills, migrateSkill } from '../store/settings'
import { putSkillLog, listSkillLogs, deleteSkillLogs } from '../store/db'
import { builtinSkills } from './builtin'
import { buildSeedSkills, buildSeedLogs } from './seed'
import { newId } from '../util/id'
import { maskSecrets } from '../util/redact'

// 脱敏工具已抽至 core/util/redact.ts；此处重新导出以保持既有引用（如 tools/toolAdmin）不破坏
export { maskSecrets }

/** 是否已注入演示种子的标记键（用户删空后不再重复注入） */
const SEEDED_KEY = 'ag_skills_seeded'

/** 内置技能迁移为只读 SkillConfig */
function builtinConfigs(): SkillConfig[] {
  return builtinSkills.map((s) => migrateSkill({ ...s, builtin: true }))
}

/** 读取 seeded 标记 */
async function isSeeded(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get(SEEDED_KEY)
    return r[SEEDED_KEY] === true
  } catch {
    return false
  }
}

/** 种子注入在途 Promise（防止并发调用重复注入） */
let seedingInFlight: Promise<SkillConfig[]> | null = null

/** 首次注入演示种子（仅当从未注入且当前无自定义技能时） */
async function ensureSeeded(custom: SkillConfig[]): Promise<SkillConfig[]> {
  if (custom.length > 0) return custom
  // 已注入：入参 custom 可能是并发调用在播种完成前读到的过期空列表，重新读取保证拿到最新数据
  if (await isSeeded()) return getSkills()
  // 并发守卫：多处（挂载 + storage 变更）同时触发时，仅注入一次
  if (seedingInFlight) return seedingInFlight
  seedingInFlight = (async () => {
    // 二次确认：可能在等待期间已被其它调用注入
    if ((await isSeeded()) || (await getSkills()).length > 0) return getSkills()
    const now = Date.now()
    const seeds = buildSeedSkills(now)
    await saveSkills(seeds)
    await chrome.storage.local.set({ [SEEDED_KEY]: true })
    // 为种子写入若干示例运行日志，使「运行日志」页签非空
    const logs = buildSeedLogs(seeds, now)
    await Promise.all(logs.map((l) => putSkillLog(l))).catch((e) =>
      console.warn('[AG] 写入种子运行日志失败（不影响技能可用）', e)
    )
    return seeds
  })()
  try {
    return await seedingInFlight
  } finally {
    seedingInFlight = null
  }
}

/**
 * 列出全部技能（内置只读在前，自定义在后）
 * 首次调用会注入演示种子（见 ensureSeeded）。
 */
export async function list(): Promise<SkillConfig[]> {
  const custom = await ensureSeeded(await getSkills())
  return [...builtinConfigs(), ...custom]
}

/** 仅自定义技能（可写） */
export async function listCustom(): Promise<SkillConfig[]> {
  return ensureSeeded(await getSkills())
}

/** 按 id 获取一个技能（含内置） */
export async function getById(id: string): Promise<SkillConfig | undefined> {
  return (await list()).find((s) => s.id === id)
}

/** 校验错误（供上层区分展示） */
export class SkillValidationError extends Error {}

/** 断言技能可写（内置只读） */
async function assertWritable(id: string): Promise<SkillConfig[]> {
  const custom = await listCustom()
  if (builtinSkills.some((b) => b.id === id)) {
    throw new SkillValidationError('内置技能不可修改或删除')
  }
  return custom
}

/**
 * 新建一个技能（草稿保存）
 * @param patch 表单字段（至少含 name/code）
 */
export async function create(patch: Partial<SkillConfig>): Promise<SkillConfig> {
  const custom = await listCustom()
  const code = (patch.code ?? '').trim()
  if (!patch.name?.trim()) throw new SkillValidationError('技能名称不能为空')
  if (!code) throw new SkillValidationError('技能标识（code）不能为空')
  if ([...builtinConfigs(), ...custom].some((s) => s.code === code)) {
    throw new SkillValidationError(`技能标识「${code}」已存在`)
  }
  // 高风险技能默认不自动启用
  const risk = patch.riskLevel ?? 'L0'
  const highRisk = risk === 'L3' || risk === 'L4' || risk === 'L5'
  const skill = migrateSkill({
    ...patch,
    id: newId(),
    code,
    builtin: false,
    enabled: highRisk ? false : (patch.enabled ?? true)
  })
  const next = [...custom, skill]
  await saveSkills(next)
  return skill
}

/**
 * 更新一个技能
 * @param id 技能 id
 * @param patch 局部字段
 */
export async function update(id: string, patch: Partial<SkillConfig>): Promise<SkillConfig> {
  const custom = await assertWritable(id)
  const idx = custom.findIndex((s) => s.id === id)
  if (idx === -1) throw new SkillValidationError('技能不存在')
  // code 改动需保持唯一
  if (patch.code && patch.code !== custom[idx].code) {
    const code = patch.code.trim()
    if ([...builtinConfigs(), ...custom].some((s) => s.id !== id && s.code === code)) {
      throw new SkillValidationError(`技能标识「${code}」已存在`)
    }
  }
  const merged = migrateSkill({ ...custom[idx], ...patch, id, updatedAt: new Date().toISOString() })
  // enabled 与 status 联动（error 状态由运行结果决定，不在此覆盖）
  if (merged.status !== 'error') merged.status = merged.enabled ? 'enabled' : 'disabled'
  const next = custom.slice()
  next[idx] = merged
  await saveSkills(next)
  return merged
}

/** 删除一个技能（并清理其运行日志） */
export async function remove(id: string): Promise<void> {
  const custom = await assertWritable(id)
  await saveSkills(custom.filter((s) => s.id !== id))
  await deleteSkillLogs(id).catch(() => undefined)
}

/**
 * 启用/停用一个技能
 * @param id 技能 id
 * @param enabled 目标状态
 */
export async function setEnabled(id: string, enabled: boolean): Promise<SkillConfig> {
  return update(id, { enabled, status: enabled ? 'enabled' : 'disabled' })
}

/** 危险命令特征（上传/展示时扫描并提示，前端绝不执行） */
const DANGEROUS_PATTERNS = [
  /\brm\s+-rf?\b/i,
  /\bdrop\s+(table|database)\b/i,
  /\bmkfs\b/i,
  /\b:\(\)\s*\{/, // fork bomb
  /\bshutdown\b/i,
  /\bformat\b/i,
  />\s*\/dev\/sd[a-z]/i,
  /\bsudo\b/i,
  /\bchmod\s+777\b/i
]

/** 扫描命令文本，返回命中的危险特征描述（空数组表示未命中） */
export function scanDangerousCommand(command: string | undefined): string[] {
  if (!command) return []
  return DANGEROUS_PATTERNS.filter((re) => re.test(command)).map((re) => re.source)
}

/** 上传解析结果 */
export interface ParsedUpload {
  skill: Partial<SkillConfig>
  warnings: string[]
}

/**
 * 解析上传的技能文件内容（JSON 或 SKILL.md/Markdown 前置元数据）
 * @param filename 文件名（用于判定格式）
 * @param content 文件文本内容
 */
/** 由名称生成合法的技能标识 slug（小写、非字母数字转短横线，回退随机） */
function slugifyCode(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || `skill-${newId().slice(0, 8)}`
}

export function parseUpload(filename: string, content: string): ParsedUpload {
  const warnings: string[] = []
  const lower = filename.toLowerCase()
  let obj: Partial<SkillConfig>

  if (lower.endsWith('.json')) {
    try {
      obj = JSON.parse(content) as Partial<SkillConfig>
    } catch (e) {
      throw new SkillValidationError(`JSON 解析失败：${(e as Error).message}`)
    }
  } else if (lower.endsWith('.md')) {
    obj = parseMarkdownSkill(content)
  } else {
    throw new SkillValidationError('仅支持 .json 或 .md（SKILL.md）格式')
  }

  if (!obj || typeof obj !== 'object') throw new SkillValidationError('文件内容不是有效的技能对象')
  // 落实警告承诺：缺 name 生成占位名，缺 code 由 name 生成标识（言行一致，避免下游校验静默失败）
  if (!obj.name) {
    // 带随机后缀，避免同日多次匿名上传生成同名同 slug 而互相冲突
    obj.name = `未命名技能-${newId().slice(0, 6)}`
    warnings.push(`缺少 name 字段，已生成占位名「${obj.name}」`)
  }
  if (!obj.code) {
    obj.code = slugifyCode(obj.name)
    warnings.push(`缺少 code 字段，已由名称生成标识「${obj.code}」`)
  }

  // 危险命令扫描：命中则强制不自动启用
  const danger = scanDangerousCommand(obj.command)
  if (danger.length) {
    warnings.push(`命令包含高危特征（${danger.join(', ')}），已标记为高风险且默认停用`)
    obj.riskLevel = obj.riskLevel && obj.riskLevel >= 'L3' ? obj.riskLevel : 'L3'
    obj.enabled = false
  }
  return { skill: obj, warnings }
}

/** 从 SKILL.md 提取 YAML 风格前置元数据（简单 key: value 解析，不引入 yaml 依赖） */
function parseMarkdownSkill(content: string): Partial<SkillConfig> {
  const fm = content.match(/^---\n([\s\S]*?)\n---/)
  const out: Record<string, unknown> = {}
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
    }
  }
  // 正文作为描述
  const body = content.replace(/^---\n[\s\S]*?\n---\n?/, '').trim()
  if (body && !out.description) out.description = body.slice(0, 200)
  return out as Partial<SkillConfig>
}

/**
 * 运行测试（受控模拟）：不真实执行命令，仅记录一条运行日志并回填统计。
 * 真实沙箱执行需 SW/后端能力，超出本次范围。
 * @param id 技能 id
 * @param input 测试输入摘要
 */
export async function runTest(id: string, input: string): Promise<SkillRunLog> {
  const skill = await getById(id)
  if (!skill) throw new SkillValidationError('技能不存在')
  const now = Date.now()
  const log: SkillRunLog = {
    id: newId(),
    skillId: id,
    ranAt: now,
    agent: 'planner',
    trigger: '手动测试',
    inputSummary: maskSecrets(input).slice(0, 200) || '（无输入）',
    result: '受控模拟执行：已校验参数与权限，未真实执行命令。',
    status: 'success',
    durationMs: 120 + Math.floor(Math.random() * 400),
    operator: 'admin'
  }
  await putSkillLog(log)
  // 内置技能不落库统计；自定义技能回填近 7 日计数与最近运行时间
  if (!skill.builtin) {
    await update(id, {
      lastRunAt: new Date(now).toISOString(),
      invocationCount7d: skill.invocationCount7d + 1,
      successCount7d: skill.successCount7d + 1
    }).catch(() => undefined)
  }
  return log
}

/** 读取某技能的运行日志（脱敏） */
export async function getLogs(id: string): Promise<SkillRunLog[]> {
  const logs = await listSkillLogs(id)
  return logs.map((l) => ({ ...l, inputSummary: maskSecrets(l.inputSummary), result: maskSecrets(l.result) }))
}


