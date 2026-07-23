/**
 * 技能编辑器状态（每次打开抽屉创建一个实例，非模块单例）
 *
 * 持有编辑中文件包的工作副本（深拷贝，不改动源对象），管理选中文件、脏标记、
 * 文件增删改名、空文件夹（UI 态）、关键字段（分类/风险/启用）双向同步 front-matter、
 * 校验与保存。保存经 skillService.savePackage（校验→写镜像→回写→同步磁盘）。
 */
import { ref, computed } from 'vue'
import type { SkillPackage, SkillFile, SkillCategory, SkillRiskLevel } from '../../../core/types'
import * as skillService from '../../../core/skills/skillService'
import {
  SKILL_MD,
  parseFrontMatter,
  upsertFrontMatterScalar,
  byteLength
} from '../../../core/skills/skillPackage'

/** 取 SKILL.md 的 front-matter 原文块（不含 --- 包裹） */
function frontMatterBlock(md: string): string {
  return md.match(/^\s*---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
}

/** 从路径取父目录前缀（含尾部 '/'），无父目录返回 '' */
function parentDir(path: string): string {
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i + 1)
}

/**
 * 创建一个技能编辑器实例
 * @param source 源文件包（编辑=既有包；新建=脚手架包）
 * @param isNew 是否新建
 */
export function useSkillEditor(source: SkillPackage, isNew: boolean) {
  // 深拷贝工作副本：编辑期间任何改动都不触碰源对象，取消即丢弃
  const pkg = ref<SkillPackage>(structuredClone(source))

  /** 当前选中文件路径（默认 SKILL.md） */
  const selectedPath = ref<string>(SKILL_MD)
  /** 已改动的文件路径集合（含结构性改动时置 structuralDirty） */
  const dirtyPaths = ref<Set<string>>(new Set())
  /** 结构性改动（增/删/改名文件）标记 */
  const structuralDirty = ref(false)
  /** 仅存在于 UI 的空文件夹（files[] 模型不持有空目录；保存时若仍为空则丢弃） */
  const emptyDirs = ref<Set<string>>(new Set())

  /** 文件列表（按路径排序，供文件树渲染） */
  const files = computed<SkillFile[]>(() =>
    [...pkg.value.files].sort((a, b) => a.path.localeCompare(b.path))
  )

  /** 当前选中文件对象 */
  const selectedFile = computed<SkillFile | undefined>(() =>
    pkg.value.files.find((f) => f.path === selectedPath.value)
  )

  /** SKILL.md 内容（front-matter 解析与关键字段读写都基于它） */
  const skillMd = computed<string>(
    () => pkg.value.files.find((f) => f.path.toLowerCase() === SKILL_MD.toLowerCase())?.content ?? ''
  )

  /** SKILL.md 解析出的 front-matter（供头部/工具栏 chip 只读展示） */
  const meta = computed(() => parseFrontMatter(frontMatterBlock(skillMd.value)))

  /** 是否有任何未保存改动 */
  const dirty = computed(() => structuralDirty.value || dirtyPaths.value.size > 0)

  /** 校验结果（底部「目录结构有效/无效」与保存前拦截） */
  const validation = computed(() => skillService.validatePackage(pkg.value))

  /** 读取指定路径的文件内容（不存在返回空串） */
  function fileContent(path: string): string {
    return pkg.value.files.find((f) => f.path === path)?.content ?? ''
  }

  /** 写入文件内容并更新 size、脏标记（路径不存在则忽略） */
  function setFileContent(path: string, content: string): void {
    const f = pkg.value.files.find((x) => x.path === path)
    if (!f) return
    if (f.content === content) return
    f.content = content
    f.size = byteLength(content)
    dirtyPaths.value.add(path)
  }

  /** 更新 SKILL.md 内容（关键字段写回时用；按规范文件名定位，大小写不敏感） */
  function updateSkillMd(content: string): void {
    const f = pkg.value.files.find((x) => x.path.toLowerCase() === SKILL_MD.toLowerCase())
    if (!f) return
    f.content = content
    f.size = byteLength(content)
    dirtyPaths.value.add(f.path)
  }

  /** 新建文件：路径已存在则仅选中；否则追加空文件、选中、标记结构改动 */
  function createFile(path: string): void {
    const p = path.trim().replace(/^\/+/, '')
    if (!p) return
    const exists = pkg.value.files.some((f) => f.path === p)
    if (!exists) {
      pkg.value.files.push({ path: p, content: '', size: 0 })
      structuralDirty.value = true
      // 落入某空文件夹后，该文件夹不再是空 UI 节点
      emptyDirs.value.delete(parentDir(p))
    }
    selectedPath.value = p
  }

  /** 新建空文件夹（仅 UI 态，未含文件时不持久化）。name 相对当前选中文件所在目录 */
  function createFolder(name: string): void {
    const clean = name.trim().replace(/^\/+|\/+$/g, '')
    if (!clean) return
    const base = parentDir(selectedPath.value)
    emptyDirs.value.add(`${base}${clean}/`)
  }

  /** 重命名文件（SKILL.md 为事实源不可改名）；同步选中项 */
  function renameFile(oldPath: string, newPath: string): void {
    if (oldPath.toLowerCase() === SKILL_MD.toLowerCase()) return
    const p = newPath.trim().replace(/^\/+/, '')
    if (!p || p === oldPath) return
    const f = pkg.value.files.find((x) => x.path === oldPath)
    if (!f || pkg.value.files.some((x) => x.path === p)) return
    f.path = p
    structuralDirty.value = true
    if (selectedPath.value === oldPath) selectedPath.value = p
  }

  /** 删除文件（SKILL.md 不可删）；若删的是当前选中则回落 SKILL.md */
  function deleteFile(path: string): void {
    if (path.toLowerCase() === SKILL_MD.toLowerCase()) return
    const idx = pkg.value.files.findIndex((f) => f.path === path)
    if (idx === -1) return
    pkg.value.files.splice(idx, 1)
    structuralDirty.value = true
    if (selectedPath.value === path) selectedPath.value = SKILL_MD
  }

  // —— 关键字段：读自 front-matter，写经 upsertFrontMatterScalar 回 SKILL.md ——

  const category = computed<SkillCategory>({
    get: () => meta.value.category ?? 'query',
    set: (v) => updateSkillMd(upsertFrontMatterScalar(skillMd.value, 'category', v))
  })
  const riskLevel = computed<SkillRiskLevel>({
    get: () => meta.value.riskLevel ?? 'L0',
    set: (v) => updateSkillMd(upsertFrontMatterScalar(skillMd.value, 'riskLevel', v))
  })
  const enabled = computed<boolean>({
    get: () => meta.value.enabled ?? true,
    set: (v) => updateSkillMd(upsertFrontMatterScalar(skillMd.value, 'enabled', String(v)))
  })

  /** 保存整包（校验失败抛 SkillValidationError，由抽屉捕获经错误条展示） */
  async function save() {
    return skillService.savePackage(pkg.value, { isNew })
  }

  const api = {
    pkg,
    isNew,
    selectedPath,
    selectedFile,
    files,
    emptyDirs,
    meta,
    dirty,
    dirtyPaths,
    validation,
    fileContent,
    setFileContent,
    createFile,
    createFolder,
    renameFile,
    deleteFile,
    category,
    riskLevel,
    enabled,
    save
  }

  return api
}
