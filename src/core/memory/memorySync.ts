/**
 * 技能 / 工具清单 → 记忆文件自动同步
 *
 * Skills 管理台与工具权限台每次增删改（及首次加载）后，把最新清单的「名称 + 说明」回写到
 * skill-memory.md / tool-memory.md。这两个文件随插件启动经 buildMemoryFileContext 注入模型
 * 上下文（静默、不展示给用户），使模型据此了解可调用的技能与工具。
 *
 * 内容为自动生成的目录，幂等写入：与现有内容一致则跳过，不产生冗余版本/审计。
 * 按文件名精确定位；文件不存在（用户删除或未播种）时静默跳过，不自动重建。
 */
import type { SkillConfig, ToolConfig } from '../types'
import { listFiles, saveContent } from './memoryCore'

/** 同步目标文件名 */
const SKILL_FILE = 'skill-memory.md'
const TOOL_FILE = 'tool-memory.md'

/** 自动维护声明（置于文件顶部，提示勿手工编辑） */
const AUTOGEN_NOTE =
  '> 本文件由系统自动维护（依据「Skills 管理 / 工具权限」清单），随插件启动注入模型上下文以便调用。请勿手工编辑，改动会在下次同步时被覆盖。'

/** 单条说明最大字符数（超出截断，避免单条过长撑爆整表） */
const MAX_DESC_CHARS = 300

/** 整表正文最大字符数（远低于 saveContent 的 5 万字上限，留足头部/声明余量；
 * 条目极多时兜底截断，避免整表超限导致每次 load 都写入失败） */
const MAX_BODY_CHARS = 40_000

/** 把多行/多空白说明压成单行并截断，空则回退占位 */
function oneLine(text: string | undefined, fallback = '（无说明）'): string {
  const s = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!s) return fallback
  return s.length > MAX_DESC_CHARS ? `${s.slice(0, MAX_DESC_CHARS)}…` : s
}

/**
 * 把清单条目按「启用 / 已停用」分组渲染为 Markdown 列表。
 * @param items 已投影为 { name, desc, enabled, tag } 的条目
 * @param emptyHint 无任何条目时的提示文案
 */
function renderCatalog(
  items: Array<{ name: string; desc: string; enabled: boolean; tag?: string }>,
  emptyHint: string
): string {
  if (items.length === 0) return emptyHint
  const line = (it: { name: string; desc: string; tag?: string }): string =>
    `- **${it.name}**${it.tag ? `（${it.tag}）` : ''}：${it.desc}`
  const enabled = items.filter((i) => i.enabled)
  const disabled = items.filter((i) => !i.enabled)
  const blocks: string[] = []
  if (enabled.length) blocks.push(['## 可用', ...enabled.map(line)].join('\n'))
  // 已停用项也列出但标注，供模型知晓其存在却不应主动调用
  if (disabled.length) blocks.push(['## 已停用（当前不可调用）', ...disabled.map(line)].join('\n'))
  const body = blocks.join('\n\n')
  // 整表兜底截断（条目极多时）：确定性截断不破坏幂等比较
  return body.length > MAX_BODY_CHARS ? `${body.slice(0, MAX_BODY_CHARS)}\n\n…（条目过多已截断）` : body
}

/** 按文件名记录在途同步 Promise，串行化同一文件的写入，避免并发 load 各写一版冗余记录 */
const inFlight = new Map<string, Promise<boolean>>()

/**
 * 若目标记忆文件存在且内容有变化，则写入新内容（幂等）。
 * 同名文件的同步串行化：并发调用排队执行，后者在前者写完后再读最新内容判定，避免冗余版本。
 * @param name 目标文件名
 * @param title 文件正文标题
 * @param body 目录正文
 * @param summary 版本变更说明
 * @returns 是否发生了写入
 */
function writeIfChanged(name: string, title: string, body: string, summary: string): Promise<boolean> {
  const prior = inFlight.get(name) ?? Promise.resolve(false)
  // 链在上一次同步之后执行（无论其成功与否），保证同一文件的读-比-写串行
  const next = prior.catch(() => false).then(async () => {
    const files = await listFiles()
    const file = files.find((f) => f.name.toLowerCase() === name.toLowerCase())
    if (!file) return false // 文件被删除或未播种：尊重现状，不自动重建
    const content = `# ${title}\n\n${AUTOGEN_NOTE}\n\n${body}\n`
    if (content.trim() === file.content.trim()) return false // 无变化：跳过，避免冗余版本
    await saveContent(file.id, content, summary)
    return true
  })
  inFlight.set(name, next)
  // 用完即清理（仅当自己仍是最新在途任务时），防止 Map 无限增长
  void next.catch(() => undefined).finally(() => {
    if (inFlight.get(name) === next) inFlight.delete(name)
  })
  return next
}

/**
 * 同步技能清单到 skill-memory.md（名称 + 内置标记 + 描述）。
 * @param skills 全部技能（内置 + 自定义）
 * @returns 是否发生了写入
 */
export async function syncSkillMemory(skills: SkillConfig[]): Promise<boolean> {
  const items = skills.map((s) => ({
    name: s.name,
    desc: oneLine(s.description),
    enabled: s.enabled,
    tag: s.builtin ? '内置' : undefined
  }))
  const body = renderCatalog(items, '（当前无技能）')
  return writeIfChanged(SKILL_FILE, 'SKILL-MEMORY.md', body, '根据 Skills 管理清单自动同步')
}

/**
 * 同步工具清单到 tool-memory.md（名称 + 分类 + 描述）。
 * @param tools 全部工具（真实 + 自建）
 * @returns 是否发生了写入
 */
export async function syncToolMemory(tools: ToolConfig[]): Promise<boolean> {
  const items = tools.map((t) => ({
    name: t.name,
    desc: oneLine(t.description),
    enabled: t.enabled,
    tag: t.category
  }))
  const body = renderCatalog(items, '（当前无工具）')
  return writeIfChanged(TOOL_FILE, 'TOOL-MEMORY.md', body, '根据工具权限清单自动同步')
}
