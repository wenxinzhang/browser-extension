/**
 * Skill 文件包 ⇄ 运行时配置 编译层
 *
 * 磁盘/镜像存 SkillPackage（SKILL.md 为事实源）；运行时消费 SkillConfig。
 * 本模块提供双向转换：
 *   - compileSkill(pkg)   ：SKILL.md front-matter + 正文 → SkillConfig（运行时零回归的关键）
 *   - serializeSkill(cfg) ：SkillConfig → SkillPackage（编辑保存 / 旧数据迁移用）
 * front-matter 解析为轻量自研（约定字段 + 未知字段透传），不引 yaml 依赖。
 */
import type {
  SkillConfig,
  SkillPackage,
  SkillFile,
  SkillFrontMatter,
  SkillCategory,
  SkillRiskLevel,
  SkillContext,
  SkillSource
} from '../types'
import { migrateSkill } from '../store/settings'

/** SKILL.md 固定文件名（不可删、大小写不敏感匹配，写回用此规范名） */
export const SKILL_MD = 'SKILL.md'

/** 合法分类集合（解析越界值时回退用） */
const CATEGORIES: readonly SkillCategory[] = [
  'query',
  'generation',
  'operation',
  'cli',
  'decision',
  'workflow'
]
const RISK_LEVELS: readonly SkillRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']
const CONTEXTS: readonly SkillContext[] = ['none', 'page', 'selection']

/** 约定 front-matter 键（其余键归入 extra 透传） */
const KNOWN_KEYS = new Set([
  'name',
  'code',
  'icon',
  'description',
  'category',
  'riskLevel',
  'version',
  'context',
  'enabled',
  'applicableAgents',
  'triggerKeywords',
  'command'
])

/** 拆分 SKILL.md：返回 front-matter 原文块与正文（无 front-matter 时 fm 为空、body 为全文） */
function splitFrontMatter(md: string): { fm: string; body: string } {
  // 允许开头空白；front-matter 由成对 --- 包裹
  const m = md.match(/^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) return { fm: '', body: md.trim() }
  return { fm: m[1], body: md.slice(m[0].length).trim() }
}

/**
 * 解析标量值：双引号包裹的走 JSON.parse 反转义（与 buildSkillMd 的 JSON.stringify 对称，
 * 正确还原含引号/反斜杠/换行的值），失败或单引号/裸值回退去引号。
 */
function unquote(v: string): string {
  const t = v.trim()
  if (t.startsWith('"')) {
    try {
      return JSON.parse(t) as string
    } catch {
      // 非法 JSON：回退去首尾引号
    }
  }
  return t.replace(/^['"]|['"]$/g, '')
}

/** 解析行内数组 [a, b, c]（元素可为 JSON 字符串）或逗号分隔；只按引号外的英文逗号切分 */
function parseList(v: string): string[] {
  const raw = v.trim().replace(/^\[|\]$/g, '')
  if (!raw.trim()) return []
  // 优先尝试整体 JSON 数组解析（buildSkillMd 对含特殊字符元素会写成 JSON 字符串）
  const out: string[] = []
  let buf = ''
  let inStr = false
  let esc = false
  for (const ch of raw) {
    if (esc) {
      buf += ch
      esc = false
      continue
    }
    if (ch === '\\' && inStr) {
      buf += ch
      esc = true
      continue
    }
    if (ch === '"') {
      inStr = !inStr
      buf += ch
      continue
    }
    // 仅在引号外遇到英文逗号才切分（中文逗号视为内容，避免误切关键词）
    if (ch === ',' && !inStr) {
      out.push(unquote(buf))
      buf = ''
      continue
    }
    buf += ch
  }
  if (buf.trim()) out.push(unquote(buf))
  return out.filter(Boolean)
}

/**
 * 解析 SKILL.md front-matter 为结构化元数据
 *
 * 仅支持约定字段的简单 `key: value`（含行内数组）；未知键归入 extra 原样透传。
 * 不支持嵌套 YAML（如 playbook 多层结构）——剧本正文的复杂结构由 serialize/compile 经 JSON 兜底承载。
 * @param fm front-matter 原文（不含 --- 包裹）
 */
export function parseFrontMatter(fm: string): SkillFrontMatter {
  const out: SkillFrontMatter = {}
  const extra: Record<string, string> = {}
  for (const line of fm.split(/\r?\n/)) {
    // 跳过空行与注释
    if (!line.trim() || /^\s*#/.test(line)) continue
    const m = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
    if (!m) continue
    const key = m[1]
    const val = m[2]
    switch (key) {
      case 'name':
      case 'code':
      case 'icon':
      case 'description':
      case 'command':
        out[key] = unquote(val)
        break
      case 'version':
        out.version = unquote(val)
        break
      case 'category': {
        const c = unquote(val) as SkillCategory
        if (CATEGORIES.includes(c)) out.category = c
        break
      }
      case 'riskLevel': {
        const r = unquote(val) as SkillRiskLevel
        if (RISK_LEVELS.includes(r)) out.riskLevel = r
        break
      }
      case 'context': {
        const ctx = unquote(val) as SkillContext
        if (CONTEXTS.includes(ctx)) out.context = ctx
        break
      }
      case 'enabled':
        out.enabled = /^true$/i.test(unquote(val))
        break
      case 'applicableAgents':
        out.applicableAgents = parseList(val)
        break
      case 'triggerKeywords':
        out.triggerKeywords = parseList(val)
        break
      default:
        if (!KNOWN_KEYS.has(key)) extra[key] = unquote(val)
    }
  }
  if (Object.keys(extra).length) out.extra = extra
  return out
}

/** 剧本正文的独立文件名（嵌套结构不塞 front-matter，单独存 JSON，人类可读） */
export const PLAYBOOK_JSON = 'playbook.json'

/**
 * 结构化元数据文件名。
 *
 * front-matter 只承载人类可读的简单标量（name/icon/keywords 等），无法无损表达
 * triggerRules 全字段、permissions、capabilities、schema 等复杂结构。这些完整存 meta.json，
 * compileSkill 优先从此读回，保证运行时消费字段（剧本匹配的 regexPatterns/autoTrigger、
 * 权限、超时等）往返零丢失。meta.json 缺失时回退 front-matter（兼容手写包）。
 */
export const META_JSON = 'meta.json'

/** meta.json 承载的字段（SkillConfig 中无法经 front-matter 无损往返的部分） */
interface SkillMeta {
  triggerRules?: SkillConfig['triggerRules']
  permissions?: SkillConfig['permissions']
  capabilities?: SkillConfig['capabilities']
  applicableAgentIds?: SkillConfig['applicableAgentIds']
  timeout?: SkillConfig['timeout']
  retryCount?: SkillConfig['retryCount']
  inputSchema?: SkillConfig['inputSchema']
  outputSchema?: SkillConfig['outputSchema']
  workDirectory?: SkillConfig['workDirectory']
  // status：error 态不可由 enabled 推导，须持久化否则往返被归一（skillService 的 !=='error' 保护失效）
  status?: SkillConfig['status']
  // —— 统计/版本/时间戳类：migrateSkill 会重置，必须持久化否则每次编译往返归零 ——
  versions?: SkillConfig['versions']
  createdAt?: SkillConfig['createdAt']
  createdBy?: SkillConfig['createdBy']
  updatedBy?: SkillConfig['updatedBy']
  lastRunAt?: SkillConfig['lastRunAt']
  invocationCount7d?: SkillConfig['invocationCount7d']
  successCount7d?: SkillConfig['successCount7d']
  failureCount7d?: SkillConfig['failureCount7d']
}

/** 在包内按路径取文件（SKILL.md 大小写不敏感） */
export function findFile(pkg: SkillPackage, path: string): SkillFile | undefined {
  const lower = path.toLowerCase()
  return pkg.files.find((f) => f.path.toLowerCase() === lower)
}

/** 取 SKILL.md 文件（大小写不敏感） */
export function getSkillMd(pkg: SkillPackage): SkillFile | undefined {
  return findFile(pkg, SKILL_MD)
}

/**
 * 编译文件包为运行时 SkillConfig（关键路径：运行时/剧本消费此产物，须零回归）
 *
 * @param pkg 文件包
 * @param opts.id 稳定的运行时 id（迁移/镜像时传入既有 id，避免命令注册键漂移）
 */
export function compileSkill(pkg: SkillPackage, opts: { id?: string } = {}): SkillConfig {
  const md = getSkillMd(pkg)
  const { fm, body } = md ? splitFrontMatter(md.content) : { fm: '', body: '' }
  const meta = parseFrontMatter(fm)

  // 剧本正文：优先取包内 playbook.json
  let playbook: SkillConfig['playbook']
  const pbFile = findFile(pkg, PLAYBOOK_JSON)
  if (pbFile) {
    try {
      playbook = JSON.parse(pbFile.content) as SkillConfig['playbook']
    } catch {
      // 解析失败忽略：不阻断编译，剧本能力降级为空
    }
  }

  // 结构化元数据：优先取包内 meta.json（承载 triggerRules 全字段/权限/能力/超时/schema 等，
  // 这些无法经 front-matter 无损往返，缺失时回退 front-matter 的 keywords/agents 兼容手写包）
  let sMeta: SkillMeta = {}
  const metaFile = findFile(pkg, META_JSON)
  if (metaFile) {
    try {
      sMeta = JSON.parse(metaFile.content) as SkillMeta
    } catch {
      // 解析失败忽略：降级为 front-matter 兜底
    }
  }

  // triggerRules：meta.json 为准；无 meta 时用 front-matter keywords 兜底重建
  const triggerRules =
    sMeta.triggerRules ??
    (meta.triggerKeywords
      ? {
          keywords: meta.triggerKeywords,
          excludedKeywords: [],
          regexPatterns: [],
          priority: 1,
          autoTrigger: false,
          requireConfirmation: true
        }
      : undefined)

  // 交给现有 migrateSkill 回填所有管理字段，保证与旧路径产物结构一致（零回归核心）
  const compiled = migrateSkill({
    id: opts.id ?? pkg.id ?? pkg.code,
    code: pkg.code,
    name: meta.name,
    icon: meta.icon,
    description: meta.description,
    promptTemplate: body,
    context: meta.context,
    category: meta.category,
    riskLevel: meta.riskLevel,
    version: meta.version,
    enabled: meta.enabled,
    command: meta.command,
    // 适用智能体：meta.json 为准，回退 front-matter
    applicableAgentIds: sMeta.applicableAgentIds ?? meta.applicableAgents,
    builtin: pkg.source === 'builtin',
    triggerRules,
    // 以下结构化字段仅存于 meta.json；缺失时交给 migrateSkill 填默认值
    permissions: sMeta.permissions,
    capabilities: sMeta.capabilities,
    timeout: sMeta.timeout,
    retryCount: sMeta.retryCount,
    inputSchema: sMeta.inputSchema,
    outputSchema: sMeta.outputSchema,
    workDirectory: sMeta.workDirectory,
    status: sMeta.status,
    // 统计/版本/时间戳：从 meta.json 回填，否则 migrateSkill 会归零/重生成（数据丢失回归）
    versions: sMeta.versions,
    createdAt: sMeta.createdAt,
    createdBy: sMeta.createdBy,
    updatedBy: sMeta.updatedBy,
    lastRunAt: sMeta.lastRunAt,
    invocationCount7d: sMeta.invocationCount7d,
    successCount7d: sMeta.successCount7d,
    failureCount7d: sMeta.failureCount7d,
    playbook,
    updatedAt: pkg.updatedAt
  })
  // 透出来源信息（migrateSkill 不含这两个字段）——供管理台来源页签筛选与"待更新"比对
  compiled.source = pkg.source
  compiled.remoteVersion = pkg.remoteVersion
  return compiled
}

/** UTF-8 字节长度（用于 SkillFile.size） */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/** 转义 front-matter 标量：含特殊字符时加引号 */
function escapeScalar(v: string): string {
  if (v === '' || /[:#\-[\]{}",\n]/.test(v)) return JSON.stringify(v)
  return v
}

/**
 * 在 SKILL.md 的 front-matter 中插入/更新一个标量键（供编辑抽屉的关键字段表单写回）。
 *
 * 仅用于 category/riskLevel/enabled 等 front-matter 权威字段：命中同名键则原地改写该行，
 * 否则追加到 front-matter 末尾；不触碰正文与其它键。无 front-matter 时在顶部补建一个包裹块。
 * value 为已按目标格式序列化的字面量（枚举/布尔直接传原值；字符串需调用方先 JSON.stringify）。
 * key 限定为已知安全标识符（[A-Za-z]），故直接用于正则无需转义。
 */
export function upsertFrontMatterScalar(md: string, key: string, value: string): string {
  const line = `${key}: ${value}`
  const m = md.match(/^(\s*)---\r?\n([\s\S]*?)\r?\n---(\r?\n?)/)
  if (!m) {
    // 无 front-matter：顶部补建一个仅含该键的包裹块，正文原样接在后面
    return `---\n${line}\n---\n\n${md.trim()}`
  }
  const lead = m[1] ?? ''
  const fm = m[2]
  const closingNl = m[3] || '\n'
  const tail = md.slice(m[0].length)
  const keyRe = new RegExp(`^${key}[ \\t]*:.*$`, 'm')
  const newFm = keyRe.test(fm) ? fm.replace(keyRe, line) : `${fm}\n${line}`
  return `${lead}---\n${newFm}\n---${closingNl}${tail}`
}

/** 组装 SKILL.md 文本（front-matter + 正文） */
export function buildSkillMd(cfg: SkillConfig): string {
  const lines: string[] = ['---']
  lines.push(`name: ${escapeScalar(cfg.name)}`)
  lines.push(`code: ${escapeScalar(cfg.code)}`)
  lines.push(`icon: ${escapeScalar(cfg.icon)}`)
  if (cfg.description) lines.push(`description: ${escapeScalar(cfg.description)}`)
  lines.push(`category: ${cfg.category}`)
  lines.push(`riskLevel: ${cfg.riskLevel}`)
  lines.push(`version: ${escapeScalar(cfg.version)}`)
  lines.push(`context: ${cfg.context}`)
  lines.push(`enabled: ${cfg.enabled}`)
  if (cfg.applicableAgentIds.length) {
    lines.push(`applicableAgents: [${cfg.applicableAgentIds.map(escapeScalar).join(', ')}]`)
  }
  if (cfg.triggerRules.keywords.length) {
    lines.push(`triggerKeywords: [${cfg.triggerRules.keywords.map(escapeScalar).join(', ')}]`)
  }
  if (cfg.command) lines.push(`command: ${escapeScalar(cfg.command)}`)
  lines.push('---', '')
  lines.push(cfg.promptTemplate || '')
  return lines.join('\n')
}

/**
 * 序列化 SkillConfig 为文件包（编辑保存 / 旧数据迁移）
 *
 * 保留传入包已有的附属文件（references/scripts 等），仅覆盖 SKILL.md 与 playbook.json，
 * 避免序列化把用户其它文件冲掉。
 * @param cfg 运行时配置
 * @param existing 既有文件包（保留其附属文件）
 */
export function serializeSkill(cfg: SkillConfig, existing?: SkillPackage): SkillPackage {
  const source: SkillSource =
    existing?.source ?? (cfg.builtin ? 'builtin' : 'installed')
  // 保留除 SKILL.md / playbook.json / meta.json 外的既有文件（这三者由本函数重写）
  const kept = (existing?.files ?? []).filter((f) => {
    const p = f.path.toLowerCase()
    return (
      p !== SKILL_MD.toLowerCase() &&
      p !== PLAYBOOK_JSON.toLowerCase() &&
      p !== META_JSON.toLowerCase()
    )
  })
  const mdText = buildSkillMd(cfg)
  const files: SkillFile[] = [{ path: SKILL_MD, content: mdText, size: byteLength(mdText) }]
  // meta.json：完整结构化字段，保证 triggerRules 全字段/权限/能力/超时/schema 往返零丢失
  const sMeta: SkillMeta = {
    triggerRules: cfg.triggerRules,
    permissions: cfg.permissions,
    capabilities: cfg.capabilities,
    applicableAgentIds: cfg.applicableAgentIds,
    timeout: cfg.timeout,
    retryCount: cfg.retryCount,
    inputSchema: cfg.inputSchema,
    outputSchema: cfg.outputSchema,
    workDirectory: cfg.workDirectory,
    status: cfg.status,
    // 统计/版本/时间戳：持久化，否则 compile 往返被 migrateSkill 归零/重生成
    versions: cfg.versions,
    createdAt: cfg.createdAt,
    createdBy: cfg.createdBy,
    updatedBy: cfg.updatedBy,
    lastRunAt: cfg.lastRunAt,
    invocationCount7d: cfg.invocationCount7d,
    successCount7d: cfg.successCount7d,
    failureCount7d: cfg.failureCount7d
  }
  const metaText = JSON.stringify(sMeta, null, 2)
  files.push({ path: META_JSON, content: metaText, size: byteLength(metaText) })
  if (cfg.playbook) {
    const pb = JSON.stringify(cfg.playbook, null, 2)
    files.push({ path: PLAYBOOK_JSON, content: pb, size: byteLength(pb) })
  }
  files.push(...kept)
  return {
    code: cfg.code,
    id: cfg.id || existing?.id,
    files,
    source,
    updatedAt: cfg.updatedAt ?? new Date().toISOString(),
    remoteVersion: existing?.remoteVersion,
    hubRef: existing?.hubRef
  }
}
