/**
 * 技能包 ZIP 导入（解压 → 重建 SkillPackage）
 *
 * 与 skillZip.ts（导出）互逆：读回 `<code>/<相对路径>` 结构的 zip，
 * 剥掉根目录、按扩展名判定二进制（二进制转 base64，文本按 UTF-8 解码），
 * 重建 SkillPackage 供 skillService.savePackage 校验落库。纯前端，用 fflate 同步解压。
 */
import { unzipSync, strFromU8 } from 'fflate'
import type { SkillPackage, SkillFile } from '../types'
import { isBinaryPath } from './skillDisk'
import { getSkillMd, parseFrontMatter, byteLength } from './skillPackage'
import { newId } from '../util/id'

/** 把字符串降解为合法 slug（小写，非字母数字转短横线）；无可用字符时返回空串。 */
function toSlug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * 由候选来源依次派生技能标识：优先 name，其次根目录名，最后回退随机。
 * 逐个 toSlug，取第一个非空结果——避免「中文 name 非空但降解为空」直接短路掉可用的英文根目录名。
 * @param candidates 候选来源（按优先级，如 [name, rootDir]）
 */
function deriveCode(...candidates: string[]): string {
  for (const c of candidates) {
    const slug = toSlug(c)
    if (slug) return slug
  }
  return `skill-${newId().slice(0, 8)}`
}

/** 抽取 SKILL.md 的 front-matter 文本块（与 skillPackage.splitFrontMatter 同正则） */
function extractFrontMatter(md: string): string {
  return md.match(/^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/)?.[1] ?? ''
}

/** 在 SKILL.md front-matter 内注入/覆盖一个标量字段（插到开头 --- 之后），供缺失字段补齐后回写 */
function injectFrontMatterField(md: string, key: string, value: string): string {
  const m = md.match(/^(\s*---\r?\n)/)
  if (!m) {
    // 无 front-matter：整体加一段最小 front-matter 包裹
    return `---\n${key}: ${value}\n---\n\n${md}`
  }
  return md.slice(0, m[0].length) + `${key}: ${value}\n` + md.slice(m[0].length)
}

/** Uint8Array → base64（二进制文件正文编码，供镜像/磁盘存储） */
function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  // 分块拼接，避免超长字符串 apply 溢出调用栈
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

/**
 * 从 zip 条目路径剥掉统一的根目录段。
 * 导出时以 `<code>/` 为根；若所有条目共享同一首段，则剥掉它，返回包内相对路径。
 * 无统一根（少见）时原样返回。
 * @param paths 全部条目路径
 */
function stripCommonRoot(paths: string[]): (p: string) => string {
  const segs = paths
    .filter((p) => !p.endsWith('/'))
    .map((p) => p.split('/')[0])
  const first = segs[0]
  const shared = first !== undefined && segs.every((s) => s === first)
  return (p: string) => {
    if (!shared) return p
    const idx = p.indexOf('/')
    return idx >= 0 ? p.slice(idx + 1) : p
  }
}

/** ZIP 导入错误（供上层区分展示） */
export class SkillZipImportError extends Error {}

/**
 * 解析一个技能包 zip 的字节流，重建 SkillPackage（未落库）。
 * - 必含 SKILL.md（可在根目录下 <code>/SKILL.md）
 * - code 取自 SKILL.md front-matter（与 validatePackage 的事实源一致）
 * @param zipBytes zip 文件字节
 * @throws SkillZipImportError 解压失败 / 空包 / 缺 SKILL.md / 缺 code
 */
export function parseSkillZip(zipBytes: Uint8Array): SkillPackage {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zipBytes)
  } catch (e) {
    throw new SkillZipImportError(`ZIP 解压失败：${(e as Error)?.message ?? '文件损坏或非 zip 格式'}`)
  }

  // 过滤目录条目（以 / 结尾）与空路径
  const paths = Object.keys(entries).filter((p) => p && !p.endsWith('/'))
  if (paths.length === 0) throw new SkillZipImportError('ZIP 内没有文件')

  const strip = stripCommonRoot(paths)
  // 记录公共根目录名，作为缺 code/name 时的 slug 兜底来源
  const rootDir = (() => {
    const first = paths[0]?.split('/')[0]
    const shared = first !== undefined && paths.every((p) => p.split('/')[0] === first)
    return shared && paths[0].includes('/') ? first : ''
  })()

  const files: SkillFile[] = []
  for (const raw of paths) {
    const rel = strip(raw).trim()
    if (!rel) continue
    const bytes = entries[raw]
    if (isBinaryPath(rel)) {
      const content = bytesToBase64(bytes)
      files.push({ path: rel, content, size: bytes.length, binary: true })
    } else {
      const content = strFromU8(bytes)
      files.push({ path: rel, content, size: byteLength(content) })
    }
  }

  const pkg: SkillPackage = {
    code: '',
    files,
    source: 'imported',
    updatedAt: new Date().toISOString()
  }

  // SKILL.md 是技能事实源，必须存在
  const md = getSkillMd(pkg)
  if (!md) throw new SkillZipImportError('ZIP 内缺少 SKILL.md（技能事实源）')

  // 用规范的 parseFrontMatter 解析（与 compileSkill 同一路径），避免 ad-hoc 正则漏解析
  const fm = parseFrontMatter(extractFrontMatter(md.content))
  let code = fm.code?.trim()

  // 容忍外部技能包（如标准 Agent Skill：只有 name 无本 app 特有的 code）：
  // 缺 code 时由 name / 根目录名派生 slug，并回写进 SKILL.md front-matter，
  // 使 validatePackage 的「front-matter.code === pkg.code」一致性校验通过。
  if (!code) {
    // 优先 name，其次根目录名，最后随机——中文 name 降解为空时不短路掉可用的英文根目录名
    code = deriveCode(fm.name?.trim() ?? '', rootDir)
    md.content = injectFrontMatterField(md.content, 'code', code)
    md.size = byteLength(md.content)
  }

  pkg.code = code
  return pkg
}
