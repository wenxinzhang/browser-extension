/**
 * 技能包 ZIP 打包导出
 *
 * 把一个 SkillPackage 的文件（SKILL.md / meta.json / playbook.json / references / scripts…）
 * 打成 <code>/… 结构的 zip，供用户下载、备份或分享。纯前端，用 fflate 同步压缩。
 * 二进制文件（binary=true，content 为 base64）解码回字节后打包；文本按 UTF-8 编码。
 */
import { zipSync, strToU8, type Zippable } from 'fflate'
import type { SkillPackage } from '../types'

/** base64 → Uint8Array（二进制文件正文还原） */
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/**
 * 把技能包打成 zip 字节流。目录结构以 code 为根：<code>/SKILL.md 等。
 * @param pkg 技能文件包
 * @returns zip 文件字节
 */
export function zipSkillPackage(pkg: SkillPackage): Uint8Array {
  const root = pkg.code || 'skill'
  const tree: Zippable = {}
  for (const f of pkg.files) {
    const bytes = f.binary ? base64ToBytes(f.content) : strToU8(f.content)
    // 以 code 为根目录，保留包内相对路径
    tree[`${root}/${f.path}`] = bytes
  }
  return zipSync(tree, { level: 6 })
}

/**
 * 在浏览器中触发下载一个技能包 zip。
 * @param pkg 技能文件包
 */
export function downloadSkillZip(pkg: SkillPackage): void {
  const bytes = zipSkillPackage(pkg)
  // 复制到独立 ArrayBuffer，避免 Blob 持有 fflate 内部可能复用的底层缓冲
  const buf = bytes.slice().buffer
  const blob = new Blob([buf], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `${pkg.code || 'skill'}.zip`
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    // 延迟释放，确保下载已开始
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
