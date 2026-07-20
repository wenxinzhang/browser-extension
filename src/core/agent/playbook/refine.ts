/**
 * 任务剧本 —— 模型精炼（累计命中满 N 次后出新版本）
 *
 * 剧本被复用足够多次后，借模型对其正文做一次"去冗余步骤 / 补边界要点"的精炼，
 * 写入技能 versions 新版本（版本号递增，note 记录精炼前的步骤摘要以便回溯——受现有
 * SkillVersion 结构限制，不存整份正文快照）。精炼只重写 intent/planSteps/actionHints，
 * 保留命中统计与触发规则不变。
 *
 * best-effort：无模型 / 解析失败 / 未达触发次数均安静跳过，不影响主流程。
 * 纯函数（触发判定 / 摘要组装）导出供单测。
 */
import type { PlaybookBody, SkillConfig, SkillVersion } from '../../types'
import { bumpVersion } from '../../memory/memoryCore'
import { parseCaptureJson } from './capture'

/** 每累计命中这么多次触发一次精炼 */
export const REFINE_EVERY_HITS = 5

/**
 * 是否到达精炼触发点：命中数为触发步长的正整数倍（纯函数）。
 * @param hitTotal 剧本累计命中次数
 */
export function shouldRefine(hitTotal: number): boolean {
  return hitTotal > 0 && hitTotal % REFINE_EVERY_HITS === 0
}

/** 精炼系统提示：对单条剧本正文去冗余、补边界，输出结构化 JSON */
const REFINE_PROMPT = `你是任务剧本优化助手。给定一条被多次复用的"任务剧本"（意图、计划步骤、动作要点），请在不改变其适用范围的前提下优化它：

- 合并/删除冗余或重复的步骤，让计划更精炼；
- 补充过往容易遗漏的边界要点（如"页面未加载好先 wait""找不到目标先 scroll"）；
- 保持意图的泛化程度不变，不要写入具体个例值或 DOM 元素编号。

严格输出单个 JSON 对象，不要输出 JSON 以外任何文字：
{"intent":"...","planSteps":["...","..."],"actionHints":["..."]}`

/**
 * 把当前剧本正文组装成给模型的精炼输入摘要（纯函数）。
 * @param pb 剧本正文
 */
export function buildRefineDigest(pb: PlaybookBody): string {
  const parts = [
    `意图：${pb.intent}`,
    `计划步骤：\n${pb.planSteps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
  ]
  if (pb.actionHints.length) parts.push(`动作要点：\n${pb.actionHints.map((h) => `- ${h}`).join('\n')}`)
  return parts.join('\n\n')
}

/**
 * 把精炼后的正文合并回原剧本：只替换 intent/planSteps/actionHints，保留命中统计。
 * @param pb 原剧本正文
 * @param refined 精炼产出（parseCaptureJson 结果）
 */
export function mergeRefined(
  pb: PlaybookBody,
  refined: { intent: string; planSteps: string[]; actionHints: string[] }
): PlaybookBody {
  return {
    ...pb,
    intent: refined.intent,
    planSteps: refined.planSteps,
    actionHints: refined.actionHints
  }
}

/**
 * 调模型精炼一份剧本正文（无模型/失败返回 null，不抛出）。
 * 复用 capture 的 parseCaptureJson 解析（结构一致，keywords 忽略）。
 * @param pb 当前剧本正文
 * @param signal 中断信号
 */
async function callRefine(
  pb: PlaybookBody,
  signal?: AbortSignal
): Promise<{ intent: string; planSteps: string[]; actionHints: string[] } | null> {
  try {
    const { getModels, getPreferences, resolveActiveModel } = await import('../../store/settings')
    const [models, prefs] = await Promise.all([getModels(), getPreferences()])
    const model = resolveActiveModel(models, prefs.activeModelId)
    if (!model) return null

    const { chat } = await import('../../llm')
    const { newId } = await import('../../util/id')
    const now = Date.now()
    const reqMessages = [
      { id: newId(), role: 'system' as const, content: REFINE_PROMPT, createdAt: now },
      { id: newId(), role: 'user' as const, content: buildRefineDigest(pb), createdAt: now }
    ]
    let text = ''
    for await (const delta of chat(model, reqMessages, { signal })) {
      if (delta.content) text += delta.content
    }
    const parsed = parseCaptureJson(text)
    if (!parsed) return null
    return { intent: parsed.intent, planSteps: parsed.planSteps, actionHints: parsed.actionHints }
  } catch {
    return null
  }
}

/**
 * 命中反馈后按需精炼：若达触发点则精炼正文、递增版本并写版本记录（best-effort）。
 *
 * 由 feedback 在成功命中、统计更新后调用。读取的是已写入新统计的技能，故 hitTotal
 * 判定基于最新值。任何失败静默跳过。
 * @param skillId 剧本技能 ID
 * @param signal 中断信号
 * @returns 是否实际精炼并写入了新版本
 */
export async function maybeRefineAfterHit(skillId: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const svc = await import('../../skills/skillService')
    const skill = await svc.getById(skillId)
    if (!skill || skill.builtin || !skill.playbook) return false
    if (!shouldRefine(skill.playbook.hitTotal)) return false

    const refined = await callRefine(skill.playbook, signal)
    if (!refined) return false

    const nextVersion = bumpVersion(skill.version)
    const prevSteps = skill.playbook.planSteps.join(' / ')
    const versionEntry: SkillVersion = {
      version: nextVersion,
      note: `模型精炼（命中 ${skill.playbook.hitTotal} 次触发）。精炼前步骤：${prevSteps}`.slice(0, 500),
      updatedAt: new Date().toISOString(),
      updatedBy: 'system'
    }
    const patch: Partial<SkillConfig> = {
      playbook: mergeRefined(skill.playbook, refined),
      version: nextVersion,
      versions: [...(skill.versions ?? []), versionEntry]
    }
    await svc.update(skillId, patch)
    return true
  } catch {
    return false
  }
}
