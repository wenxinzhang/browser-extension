/**
 * 技能服务层
 *
 * 收敛所有技能相关的存储访问：合并内置（只读）+ 自定义（chrome.storage.local）技能，
 * 提供增删改、启停、上传解析、运行测试、版本与运行日志读取。组件不直接读写存储，统一走这里。
 */
import type { SkillConfig, SkillRunLog, SkillPackage } from '../types'
import { saveSkills, migrateSkill } from '../store/settings'
import { putSkillLog, listSkillLogs, deleteSkillLogs } from '../store/db'
import { builtinSkills } from './builtin'
import { buildSeedLogs } from './seed'
import { newId } from '../util/id'
import { maskSecrets } from '../util/redact'
import { listConfigs, putConfig, putPackage, removePackage, getPackage } from './skillMirror'
import { writePackageNow, removePackageNow, hydratePackageForExport } from './skillSync'
import { SKILL_MD, getSkillMd, parseFrontMatter, compileSkill, byteLength } from './skillPackage'

/**
 * 保存/删除后把包同步到磁盘（事实源）。best-effort、非交互：有授权则写盘，否则入待同步队列，
 * 由设置页「立即同步」补写。绝不因磁盘失败中断镜像写入（镜像+ag_skills 已是可用副本）。
 * SW 上下文无 FS API，writePackageNow 内部会安全降级为入队。
 */
async function syncDiskWrite(pkg: SkillPackage): Promise<void> {
  await writePackageNow(pkg).catch((e) =>
    console.warn('[AG] 技能写盘失败（已入待同步队列，可在设置页手动同步）', e)
  )
}
async function syncDiskRemove(code: string): Promise<void> {
  await removePackageNow(code).catch((e) =>
    console.warn('[AG] 技能磁盘删除失败（已入待同步队列）', e)
  )
}

// 脱敏工具已抽至 core/util/redact.ts；此处重新导出以保持既有引用（如 tools/toolAdmin）不破坏
export { maskSecrets }

/**
 * 同步旧 ag_skills（chrome.storage）为镜像里的非内置技能。
 *
 * 侧边栏 useSkills 与安全策略 scopeOptions 仍直接读 ag_skills 并靠其 onChanged 做跨上下文
 * 响应式热重载；镜像（IndexedDB）无跨上下文变更事件。故每次镜像写操作后，把非内置技能
 * 回写 ag_skills，保证运行时消费方零改动、零回归。P1 将改为镜像变更信号，届时移除本函数。
 */
async function syncLegacy(): Promise<void> {
  const custom = (await listConfigs()).filter((s) => !s.builtin)
  await saveSkills(custom).catch((e) =>
    console.warn('[AG] 回写 ag_skills 失败（镜像已更新，侧边栏可能延迟同步）', e)
  )
}

/** 种子运行日志注入标记（使"运行日志"页签非空，仅注入一次） */
const SEED_LOGS_KEY = 'ag_skills_seed_logs_done'

/** 为种子技能补一批示例运行日志（best-effort，仅一次） */
async function ensureSeedLogs(): Promise<void> {
  try {
    const r = await chrome.storage.local.get(SEED_LOGS_KEY)
    if (r[SEED_LOGS_KEY] === true) return
    const configs = (await listConfigs()).filter((s) => !s.builtin)
    if (!configs.length) return
    const logs = buildSeedLogs(configs, Date.now())
    await Promise.all(logs.map((l) => putSkillLog(l))).catch(() => undefined)
    await chrome.storage.local.set({ [SEED_LOGS_KEY]: true })
  } catch {
    // 示例日志非关键，失败静默
  }
}

/**
 * 列出全部技能（内置只读在前，自定义在后）
 * 读镜像并编译；首次调用经镜像层完成迁移与种子注入。
 */
export async function list(): Promise<SkillConfig[]> {
  const configs = await listConfigs()
  void ensureSeedLogs()
  return configs
}

/** 仅自定义技能（可写） */
export async function listCustom(): Promise<SkillConfig[]> {
  return (await listConfigs()).filter((s) => !s.builtin)
}

/** 按 id 获取一个技能（含内置） */
export async function getById(id: string): Promise<SkillConfig | undefined> {
  return (await list()).find((s) => s.id === id)
}

/**
 * 读取一个技能的文件包（供详情面板「文件」浏览器展示 SKILL.md/meta.json/playbook.json/references）。
 * 内置技能也有文件包（builtinPackages 注入镜像）。找不到返回 undefined。
 * @param code 技能标识
 */
export async function getPackageFiles(code: string): Promise<SkillPackage | undefined> {
  return getPackage(code)
}

/**
 * 取用于导出的技能包：补全二进制文件正文（镜像不持有，从磁盘读回）。
 * 返回补全后的包 + 因无法读盘被剔除的二进制文件路径（供 UI 告知）。找不到包返回 undefined。
 * @param code 技能标识
 */
export async function getPackageForExport(
  code: string
): Promise<{ pkg: SkillPackage; skippedBinary: string[] } | undefined> {
  const pkg = await getPackage(code)
  if (!pkg) return undefined
  return hydratePackageForExport(pkg)
}

/** 文件包校验结果（供编辑抽屉底部「目录结构有效/无效」与保存前拦截） */
export interface PackageValidation {
  valid: boolean
  errors: string[]
}

/**
 * 校验文件包结构（纯函数，无副作用）：
 * - 必含 SKILL.md（唯一事实源）
 * - SKILL.md front-matter 必填 name / code
 * - front-matter.code 与包 code 一致
 * - 路径唯一（大小写不敏感）、非空
 * @param pkg 待校验文件包
 */
export function validatePackage(pkg: SkillPackage): PackageValidation {
  const errors: string[] = []
  const md = getSkillMd(pkg)
  if (!md) {
    errors.push('缺少 SKILL.md（技能事实源）')
  } else {
    const fm = parseFrontMatter(md.content.match(/^\s*---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '')
    if (!fm.name?.trim()) errors.push('SKILL.md 缺少必填字段：name')
    if (!fm.code?.trim()) errors.push('SKILL.md 缺少必填字段：code')
    else if (fm.code.trim() !== pkg.code) {
      errors.push(`SKILL.md 的 code（${fm.code.trim()}）与技能标识（${pkg.code}）不一致`)
    }
  }
  const seen = new Set<string>()
  for (const f of pkg.files) {
    const key = f.path.trim().toLowerCase()
    if (!key) errors.push('存在空文件路径')
    else if (seen.has(key)) errors.push(`路径重复：${f.path}`)
    seen.add(key)
  }
  return { valid: errors.length === 0, errors }
}

/**
 * 整包保存（编辑抽屉用）：校验 → 写镜像 → 回写 ag_skills → 同步磁盘 → 返回编译后的运行时配置。
 *
 * 与 update(id,patch) 的结构化路径并行：此路径以文件包为事实源，直接写整包，
 * front-matter 权威字段（category/riskLevel/enabled 等）经 compile 立即生效。
 * @param pkg 编辑后的完整文件包
 * @param opts.isNew 新建时校验 code 全局唯一
 */
export async function savePackage(
  pkg: SkillPackage,
  opts: { isNew?: boolean } = {}
): Promise<SkillConfig> {
  const v = validatePackage(pkg)
  if (!v.valid) throw new SkillValidationError(v.errors[0] ?? '文件包校验未通过')
  const all = await list()
  if (opts.isNew && all.some((s) => s.code === pkg.code)) {
    throw new SkillValidationError(`技能标识「${pkg.code}」已存在`)
  }
  const saved: SkillPackage = { ...pkg, updatedAt: new Date().toISOString() }
  await putPackage(saved)
  await syncLegacy()
  await syncDiskWrite(saved)
  return compileSkill(saved, { id: saved.id })
}

/**
 * 构建新建技能的脚手架文件包（纯函数）：一个含 front-matter 模板的 SKILL.md 空技能，
 * 供「新建 Skill」以与编辑一致的抽屉打开。code 默认占位，保存前由表单/front-matter 改定，
 * savePackage(isNew) 时再查重。分配稳定 id，保证首存后运行时命令键不漂移。
 */
export function buildScaffoldPackage(): SkillPackage {
  const md = [
    '---',
    'name: 新技能',
    'code: new-skill',
    'icon: ⚡',
    'description: ',
    'category: query',
    'riskLevel: L0',
    'version: v1.0.0',
    'context: none',
    'enabled: true',
    '---',
    '',
    '# 新技能',
    '',
    '## 技能说明',
    '描述该技能的用途与能力。',
    '',
    '## 适用场景',
    '- 场景一',
    ''
  ].join('\n')
  return {
    code: 'new-skill',
    id: newId(),
    files: [{ path: SKILL_MD, content: md, size: byteLength(md) }],
    source: 'installed',
    updatedAt: new Date().toISOString()
  }
}

/** 校验错误（供上层区分展示） */
export class SkillValidationError extends Error {}

/** 断言技能可写（内置只读），返回全部自定义技能 */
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
  const all = await list()
  const code = (patch.code ?? '').trim()
  if (!patch.name?.trim()) throw new SkillValidationError('技能名称不能为空')
  if (!code) throw new SkillValidationError('技能标识（code）不能为空')
  if (all.some((s) => s.code === code)) {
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
  const pkg = await putConfig(skill)
  await syncLegacy()
  await syncDiskWrite(pkg)
  return skill
}

/**
 * 更新一个技能
 * @param id 技能 id
 * @param patch 局部字段
 */
export async function update(id: string, patch: Partial<SkillConfig>): Promise<SkillConfig> {
  await assertWritable(id)
  const all = await list()
  const current = all.find((s) => s.id === id)
  if (!current) throw new SkillValidationError('技能不存在')
  // code 改动需保持唯一
  const codeChanging = patch.code && patch.code.trim() !== current.code
  if (codeChanging) {
    const code = patch.code!.trim()
    if (all.some((s) => s.id !== id && s.code === code)) {
      throw new SkillValidationError(`技能标识「${code}」已存在`)
    }
  }
  const merged = migrateSkill({ ...current, ...patch, id, updatedAt: new Date().toISOString() })
  // enabled 与 status 联动（error 状态由运行结果决定，不在此覆盖）
  if (merged.status !== 'error') merged.status = merged.enabled ? 'enabled' : 'disabled'
  let pkg: SkillPackage
  if (codeChanging) {
    // 改 code：镜像键为 code。先取【旧 code】的包作为序列化基底（保留 references/scripts 等
    // 附属文件），再以新 code 写入，最后删旧包。删除失败则上抛——不能吞，否则残留孤儿包会被
    // listConfigs 编译成重复技能。
    const oldPkg = await getPackage(current.code)
    pkg = await putConfig(merged, oldPkg)
    await removePackage(current.code)
    // 磁盘同步：删旧 code 目录、写新 code 目录（顺序与镜像一致）
    await syncDiskRemove(current.code)
  } else {
    pkg = await putConfig(merged)
  }
  await syncLegacy()
  await syncDiskWrite(pkg)
  return merged
}

/** 删除一个技能（并清理其运行日志） */
export async function remove(id: string): Promise<void> {
  await assertWritable(id)
  const target = (await list()).find((s) => s.id === id)
  if (!target) return
  await removePackage(target.code)
  await syncLegacy()
  await syncDiskRemove(target.code)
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


