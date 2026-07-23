/**
 * Skill 文件包 磁盘读写层（文件系统访问 API，仅文档上下文）
 *
 * 磁盘为事实源：<Skills 目录>/<code>/SKILL.md + references/ scripts/ ... 每个子目录一个技能包。
 * 本层只负责「目录 ⇄ SkillPackage」的读写与扫描，不含镜像/编译逻辑（见 skillMirror/skillPackage）。
 * SW 无文件系统访问 API，故本层只在选项页/侧边栏调用；后台一律走 IndexedDB 镜像。
 */
import type { SkillPackage, SkillFile, SkillSource } from '../types'
import {
  loadDirHandle,
  saveDirHandle,
  clearDirHandle,
  queryHandlePermission,
  requestHandlePermission,
  SKILLS_DIR_KEY
} from '../backup/fsHandleStore'
import { byteLength, getSkillMd } from './skillPackage'

/** 文件系统访问 API 是否可用（仅文档上下文） */
export function isFsAccessSupported(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

/** 被视为二进制的扩展名（这些文件不做文本读写，扫描时记引用不载入正文） */
const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|woff2?|ttf|eot|mp[34]|wav|bin|exe|dll|so)$/i

/** 判断路径是否二进制 */
export function isBinaryPath(path: string): boolean {
  return BINARY_EXT.test(path)
}

/** 目录选择器类型（showDirectoryPicker） */
type DirPicker = (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>

/**
 * 让用户选择 Skills 存储目录并持久化句柄（需用户手势）。
 * @returns 目录展示名；用户取消返回 null
 */
export async function pickSkillsDirectory(): Promise<string | null> {
  const picker = (globalThis as { showDirectoryPicker?: DirPicker }).showDirectoryPicker
  if (!picker) throw new Error('当前环境不支持文件系统访问 API')
  let handle: FileSystemDirectoryHandle
  try {
    handle = await picker({ mode: 'readwrite' })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return null
    throw e
  }
  await saveDirHandle(handle, SKILLS_DIR_KEY)
  return handle.name
}

/** 是否已配置 Skills 目录 */
export async function hasSkillsDirectory(): Promise<boolean> {
  return (await loadDirHandle(SKILLS_DIR_KEY)) !== null
}

/** 当前 Skills 目录展示名（未配置返回 null） */
export async function getSkillsDirLabel(): Promise<string | null> {
  const handle = await loadDirHandle(SKILLS_DIR_KEY)
  return handle?.name ?? null
}

/** 解除 Skills 目录绑定 */
export async function forgetSkillsDirectory(): Promise<void> {
  await clearDirHandle(SKILLS_DIR_KEY)
}

/** 目录授权状态：'unset'（未配）| 'granted' | 'prompt'（需重新授权）| 'denied' */
export type SkillsDirState = 'unset' | 'granted' | 'prompt' | 'denied'

/**
 * 查询 Skills 目录当前授权状态（不弹窗）。
 */
export async function getSkillsDirState(): Promise<SkillsDirState> {
  const handle = await loadDirHandle(SKILLS_DIR_KEY)
  if (!handle) return 'unset'
  const state = await queryHandlePermission(handle, 'readwrite')
  return state as SkillsDirState
}

/**
 * 确保 Skills 目录可读写：权限已授予直接返回句柄；否则按需弹窗申请（需用户手势）。
 * @param interactive 允许弹窗申请（后台/自动调用传 false）
 * @returns 已授权的目录句柄；不可用返回 null
 */
export async function ensureSkillsDir(interactive: boolean): Promise<FileSystemDirectoryHandle | null> {
  const handle = await loadDirHandle(SKILLS_DIR_KEY)
  if (!handle) return null
  const state = await queryHandlePermission(handle, 'readwrite')
  if (state === 'granted') return handle
  if (!interactive) return null
  const ok = await requestHandlePermission(handle, 'readwrite')
  return ok ? handle : null
}

/** 递归遍历一个技能子目录，收集包内相对路径的文件（二进制只记引用不载入正文） */
async function readPackageFiles(
  dir: FileSystemDirectoryHandle,
  prefix = ''
): Promise<SkillFile[]> {
  const out: SkillFile[] = []
  // for await 遍历目录项（entries 在类型定义中缺失，做结构化兜底）
  const entries = (dir as unknown as {
    entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>
  }).entries
  if (!entries) return out
  for await (const [name, handle] of entries.call(dir)) {
    const path = prefix ? `${prefix}/${name}` : name
    if (handle.kind === 'directory') {
      out.push(...(await readPackageFiles(handle as FileSystemDirectoryHandle, path)))
    } else {
      const fileHandle = handle as FileSystemFileHandle
      const file = await fileHandle.getFile()
      if (isBinaryPath(path)) {
        // 二进制：只记路径与大小，正文置空（镜像不载入，避免撑爆存储）
        out.push({ path, content: '', size: file.size, binary: true })
      } else {
        const content = await file.text()
        out.push({ path, content, size: byteLength(content) })
      }
    }
  }
  return out
}

/**
 * 扫描 Skills 目录，把每个含 SKILL.md 的子目录读为一个 SkillPackage。
 * @param handle 已授权的目录句柄
 * @param source 标记来源（磁盘扫描默认 'installed'；内置不落盘）
 */
export async function scanSkillsDir(
  handle: FileSystemDirectoryHandle,
  source: SkillSource = 'installed'
): Promise<SkillPackage[]> {
  const pkgs: SkillPackage[] = []
  const entries = (handle as unknown as {
    entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>
  }).entries
  if (!entries) return pkgs
  for await (const [name, child] of entries.call(handle)) {
    if (child.kind !== 'directory') continue
    const subDir = child as FileSystemDirectoryHandle
    const files = await readPackageFiles(subDir)
    // 仅收含 SKILL.md 的目录为技能包
    const hasSkillMd = files.some((f) => f.path.toLowerCase() === 'skill.md')
    if (!hasSkillMd) continue
    pkgs.push({
      code: name,
      files,
      source,
      updatedAt: new Date().toISOString()
    })
  }
  return pkgs
}

/** 按 '/' 逐级获取（可创建）子目录句柄 */
async function resolveDir(
  root: FileSystemDirectoryHandle,
  segments: string[]
): Promise<FileSystemDirectoryHandle> {
  let cur = root
  for (const seg of segments) {
    cur = await cur.getDirectoryHandle(seg, { create: true })
  }
  return cur
}

/** 校验包内相对路径合法（防越界/穿越；浏览器本就拒绝，此为防御性冗余） */
function sanitizeSegments(path: string): string[] {
  return path
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
}

/**
 * 把一个技能包写入磁盘目录 <root>/<code>/...（覆盖 SKILL.md 等文本文件）。
 * 二进制文件（binary，content 为空）跳过写入——正文只在磁盘、镜像不持有，无法回写。
 *
 * 只写/覆盖，绝不按 diff 推断删除：磁盘上「不在本次包内」的文件一律不动。
 * 因为无法区分「用户经资源管理器新放、镜像尚未同步」与「编辑器删掉的引用」——盲目删前者
 * 会造成静默不可逆数据丢失（removeEntry 不进回收站）。文件删除必须显式：由上层（P6 编辑器）
 * 对用户明确删除的文件调用 removeFileFromDisk。缩减文件的一致性由显式删除保证，而非 diff。
 * @param root 已授权的 Skills 目录句柄
 * @param pkg 技能包
 */
export async function writePackageToDisk(
  root: FileSystemDirectoryHandle,
  pkg: SkillPackage
): Promise<void> {
  const codeSegs = sanitizeSegments(pkg.code)
  if (!codeSegs.length) throw new Error('技能标识非法，无法写入磁盘')
  const pkgDir = await root.getDirectoryHandle(codeSegs[0], { create: true })
  // 必须有 SKILL.md 才落盘（避免写出无效技能目录）
  if (!getSkillMd(pkg)) throw new Error('技能包缺少 SKILL.md，未写入磁盘')

  for (const f of pkg.files) {
    if (f.binary) continue // 二进制正文不在镜像中，跳过
    const segs = sanitizeSegments(f.path)
    if (!segs.length) continue
    const fileName = segs.pop() as string
    const targetDir = segs.length ? await resolveDir(pkgDir, segs) : pkgDir
    const fileHandle = await targetDir.getFileHandle(fileName, { create: true })
    const writable = await fileHandle.createWritable()
    try {
      await writable.write(f.content)
    } finally {
      await writable.close()
    }
  }
}

/**
 * 显式删除某技能包内的单个文件（供编辑器「删除文件」显式调用）。
 *
 * 逐级导航到父目录；中间目录不存在则中止（不回退到上级目录，避免在错误目录误删同名文件）。
 * @param root 已授权的 Skills 目录句柄
 * @param code 技能标识（目录名）
 * @param relPath 包内相对路径（如 references/api.md）
 */
export async function removeFileFromDisk(
  root: FileSystemDirectoryHandle,
  code: string,
  relPath: string
): Promise<void> {
  const codeSegs = sanitizeSegments(code)
  const segs = sanitizeSegments(relPath)
  if (!codeSegs.length || !segs.length) return
  const fileName = segs.pop() as string
  let dir: FileSystemDirectoryHandle
  try {
    dir = await root.getDirectoryHandle(codeSegs[0])
    for (const seg of segs) {
      // 中间目录缺失 → 目标文件必然不存在，直接中止（绝不回退父目录，防误删同名文件）
      dir = await dir.getDirectoryHandle(seg)
    }
  } catch (e) {
    if ((e as Error)?.name === 'NotFoundError') return
    throw e
  }
  await dir.removeEntry(fileName).catch((e) => {
    if ((e as Error)?.name !== 'NotFoundError') throw e
  })
}

/** 字节 → base64（导出二进制文件正文用；镜像不持有二进制正文，需从磁盘读回） */
function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000 // 分块避免 String.fromCharCode 参数过多爆栈
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

/**
 * 从磁盘读回某二进制文件的正文（base64）。镜像只存二进制文件的路径与大小、正文置空，
 * 导出 ZIP 时需按此读回真实字节，否则打出 0 字节文件（静默数据丢失）。
 * 找不到目录/文件返回 null（交由调用方决定跳过并告知用户）。
 * @param root 已授权的 Skills 目录句柄
 * @param code 技能标识（目录名）
 * @param relPath 包内相对路径
 */
export async function readBinaryFileAsBase64(
  root: FileSystemDirectoryHandle,
  code: string,
  relPath: string
): Promise<string | null> {
  const codeSegs = sanitizeSegments(code)
  const segs = sanitizeSegments(relPath)
  if (!codeSegs.length || !segs.length) return null
  const fileName = segs.pop() as string
  try {
    let dir = await root.getDirectoryHandle(codeSegs[0])
    for (const seg of segs) dir = await dir.getDirectoryHandle(seg)
    const fh = await dir.getFileHandle(fileName)
    const file = await fh.getFile()
    const buf = new Uint8Array(await file.arrayBuffer())
    return bytesToBase64(buf)
  } catch {
    // 目录/文件缺失或读取失败 → 交调用方跳过
    return null
  }
}

/**
 * 从磁盘删除一个技能包目录 <root>/<code>。
 * @param root 已授权的 Skills 目录句柄
 * @param code 技能标识（目录名）
 */
export async function removePackageFromDisk(
  root: FileSystemDirectoryHandle,
  code: string
): Promise<void> {
  const segs = sanitizeSegments(code)
  if (!segs.length) return
  // removeEntry recursive 删整目录
  await root.removeEntry(segs[0], { recursive: true }).catch((e) => {
    // 目录不存在视为已删除，其余上抛
    if ((e as Error)?.name !== 'NotFoundError') throw e
  })
}
