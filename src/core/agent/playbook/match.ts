/**
 * 任务剧本 —— 匹配与注入
 *
 * 规划前按已启用剧本技能的 triggerRules（关键词/正则/优先级）匹配当前任务，按
 * 「成功率 → 优先级 → 最近命中」排序后分档组装注入文本：
 * - 1 条：直接注入该剧本
 * - 2 条：Top-2 两条并列，供 Planner 对比择优
 * - ≥3 条：调模型把同类剧本归纳成一条更通用的经验（结果按剧本集指纹缓存复用）
 *
 * 注入文本受总字符预算约束（超出降级 Top-1，再超则截断），避免上下文膨胀吞掉节省。
 * 纯函数（成功率/匹配/排序/单条渲染/指纹）导出供单测；模型归纳与主入口为副作用路径。
 */
import type { SkillConfig, PlaybookBody, PlaybookHit } from '../../types'

/** 注入文本总字符预算（超出降级 Top-1 再截断） */
export const INJECT_CHAR_BUDGET = 800

/** 一条命中的剧本（技能 + 匹配得分） */
export interface MatchedPlaybook {
  skill: SkillConfig
  playbook: PlaybookBody
  /** 命中强度（命中关键词/正则条数），用于同权重下的次级排序 */
  score: number
}

/**
 * 剧本成功率：无命中历史时给 0.5 中性值（新剧本有被试用机会，但不高于已验证者）。
 * @param pb 剧本正文
 */
export function successRate(pb: PlaybookBody): number {
  return pb.hitTotal > 0 ? pb.hitSuccess / pb.hitTotal : 0.5
}

/** 安全编译正则（非法 pattern 返回 null，不抛出） */
function safeRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'i')
  } catch {
    return null
  }
}

/**
 * 判断一个剧本技能是否命中任务文本，返回命中强度（0 表示不命中）。
 * 规则：命中任一排除词直接判 0；否则累加命中的关键词数与正则数。
 * @param skill 剧本技能
 * @param text 任务文本（原文）
 */
export function matchScore(skill: SkillConfig, text: string): number {
  const rules = skill.triggerRules
  if (!rules) return 0
  const lower = text.toLowerCase()
  // 排除词优先：命中即否决
  if (rules.excludedKeywords?.some((k) => k && lower.includes(k.toLowerCase()))) return 0
  let score = 0
  for (const k of rules.keywords ?? []) {
    if (k && lower.includes(k.toLowerCase())) score += 1
  }
  for (const p of rules.regexPatterns ?? []) {
    const re = p && safeRegex(p)
    if (re && re.test(text)) score += 1
  }
  return score
}

/**
 * 匹配并排序候选剧本（纯函数）。
 *
 * 仅纳入「启用 + workflow 类 + 有 playbook」的技能；命中后按
 * 成功率 → 触发优先级 → 命中强度 → 最近命中时间 降序排序。
 * @param taskPrompt 任务目标原文
 * @param skills 全部技能（内置 + 自定义）
 */
export function matchPlaybooks(taskPrompt: string, skills: SkillConfig[]): MatchedPlaybook[] {
  const matched: MatchedPlaybook[] = []
  for (const skill of skills) {
    if (!skill.enabled || skill.category !== 'workflow' || !skill.playbook) continue
    const score = matchScore(skill, taskPrompt)
    if (score <= 0) continue
    matched.push({ skill, playbook: skill.playbook, score })
  }
  return matched.sort((a, b) => {
    const ra = successRate(a.playbook)
    const rb = successRate(b.playbook)
    if (ra !== rb) return rb - ra
    const pa = a.skill.triggerRules?.priority ?? 0
    const pb = b.skill.triggerRules?.priority ?? 0
    if (pa !== pb) return pb - pa
    if (a.score !== b.score) return b.score - a.score
    return (b.playbook.lastHitAt ?? 0) - (a.playbook.lastHitAt ?? 0)
  })
}

/**
 * 把一条剧本渲染为注入文本块。
 * @param m 命中的剧本
 * @param label 思路标签（如"思路 A"）；省略则不加标签
 */
export function renderPlaybookBlock(m: MatchedPlaybook, label?: string): string {
  const pb = m.playbook
  const rate = Math.round(successRate(pb) * 100)
  const statHint = pb.hitTotal > 0 ? `成功率 ${rate}%，命中 ${pb.hitTotal} 次` : '尚未复用'
  const head = `${label ? `${label}（${statHint}）——` : `（${statHint}）`}${pb.intent}`
  const plan = pb.planSteps.map((s, i) => `${i + 1}. ${s}`).join('  ')
  const lines = [head, plan]
  if (pb.actionHints.length) lines.push(`要点：${pb.actionHints.join('；')}`)
  return lines.join('\n')
}

/**
 * 剧本集指纹（缓存键）：按 id + 版本 + 命中数聚合，任一剧本更新则指纹变化、缓存失效。
 * @param matched 命中的剧本列表
 */
export function playbooksFingerprint(matched: MatchedPlaybook[]): string {
  return matched
    .map((m) => `${m.skill.id}:${m.skill.version}:${m.playbook.hitTotal}`)
    .join('|')
}

/** 注入正文的引导前缀（组装最终注入文本时置于块之前） */
const INJECT_HEADER = '【已验证的成功经验】以下是过往相似任务的可行思路，请优先据此规划：'

/** 给一段正文包上引导前缀 */
function withHeader(body: string): string {
  return `${INJECT_HEADER}\n\n${body}`
}

/**
 * 组装 1~2 条剧本的并列注入文本，受预算约束逐级降级（纯函数）。
 * - 2 条：Top-2 并列（思路 A / 思路 B）；超预算降到 1 条
 * - 1 条：单条直注；仍超预算则对正文截断
 * @param matched 已排序的候选（调用方保证 length >= 1）
 * @param budget 总字符预算
 */
export function assembleInline(matched: MatchedPlaybook[], budget = INJECT_CHAR_BUDGET): string {
  if (matched.length >= 2) {
    const two = withHeader(
      [renderPlaybookBlock(matched[0], '思路 A'), renderPlaybookBlock(matched[1], '思路 B')].join('\n\n')
    )
    if (two.length <= budget) return two
  }
  // 单条（或 2 条超预算降级为 1 条）
  const one = withHeader(renderPlaybookBlock(matched[0]))
  if (one.length <= budget) return one
  // 单条仍超预算：截断正文兜底，保证注入始终在预算内
  return `${one.slice(0, budget - 1)}…`
}

/** ≥3 条归纳结果缓存（按剧本集指纹）：同组剧本未变则复用，避免重复调模型 */
const summaryCache = new Map<string, string>()

/** 归纳系统提示：把多条同类剧本合并成一条更通用的经验 */
const SUMMARIZE_PROMPT = `你是任务经验归纳助手。给定同一类任务的多条"成功剧本"（各有意图、计划步骤、动作要点），请归纳成一条更通用、更简洁的可行思路，供规划智能体参考。

要求：
- 提炼共性主干步骤，合并重复，保留关键分支要点。
- 输出纯文本（可用编号步骤 + 一行要点），不要 JSON、不要寒暄，控制在 6 行以内。`

/**
 * 调模型把 ≥3 条命中剧本归纳成一条注入正文（带指纹缓存；失败返回 null）。
 * 与 refine 的单条正文精炼场景不同，这里是「多条→一条」的跨剧本归纳。
 * @param matched 已排序的候选（length >= 3）
 * @param budget 总字符预算
 * @param signal 中断信号
 */
async function summarizeMatched(
  matched: MatchedPlaybook[],
  budget: number,
  signal?: AbortSignal
): Promise<string | null> {
  const fp = playbooksFingerprint(matched)
  const cached = summaryCache.get(fp)
  if (cached) return cached
  try {
    const { getModels, getPreferences, resolveActiveModel } = await import('../../store/settings')
    const [models, prefs] = await Promise.all([getModels(), getPreferences()])
    const model = resolveActiveModel(models, prefs.activeModelId)
    if (!model) return null

    const { chat } = await import('../../llm')
    const now = Date.now()
    const catalog = matched
      .map((m, i) => `剧本 ${i + 1}：${renderPlaybookBlock(m)}`)
      .join('\n\n')
    const reqMessages = [
      { id: `s${now}`, role: 'system' as const, content: SUMMARIZE_PROMPT, createdAt: now },
      { id: `u${now}`, role: 'user' as const, content: catalog, createdAt: now }
    ]
    let text = ''
    for await (const delta of chat(model, reqMessages, { signal })) {
      if (delta.content) text += delta.content
    }
    const body = text.trim()
    if (!body) return null
    let result = withHeader(body)
    if (result.length > budget) result = `${result.slice(0, budget - 1)}…`
    summaryCache.set(fp, result)
    return result
  } catch {
    return null
  }
}

/**
 * 匹配注入结果：注入文本 + 被注入的剧本技能 ID（供反馈记命中）+ 命中剧本展示信息（供 UI 标注）。
 * skillIds 与 hits 一一对应、同序，均覆盖全部命中剧本（含 ≥3 条被归纳的情形）。
 */
export interface PlaybookInjection {
  text: string
  skillIds: string[]
  hits: PlaybookHit[]
}

/** 从命中剧本提取 UI 展示信息（id/name/icon） */
function toHits(matched: MatchedPlaybook[]): PlaybookHit[] {
  return matched.map((m) => ({ id: m.skill.id, name: m.skill.name, icon: m.skill.icon }))
}

/**
 * 规划前主入口：匹配当前任务的剧本并组装注入文本。
 *
 * best-effort：无匹配 / 读取失败 / 模型归纳失败均返回 null（上层照常从零规划，零回归）。
 * ≥3 条时先尝试模型归纳，失败则降级为并列/单条组装，保证有匹配就有可注入内容。
 * @param taskPrompt 任务目标原文
 * @param signal 中断信号
 */
export async function buildPlaybookInjection(
  taskPrompt: string,
  signal?: AbortSignal
): Promise<PlaybookInjection | null> {
  let skills: SkillConfig[]
  try {
    const { list } = await import('../../skills/skillService')
    skills = await list()
  } catch {
    return null
  }
  const matched = matchPlaybooks(taskPrompt, skills)
  if (matched.length === 0) return null

  const skillIds = matched.map((m) => m.skill.id)
  const hits = toHits(matched)
  if (matched.length >= 3) {
    const summary = await summarizeMatched(matched, INJECT_CHAR_BUDGET, signal)
    if (summary) return { text: summary, skillIds, hits }
    // 归纳失败：降级为并列/单条组装
  }
  return { text: assembleInline(matched), skillIds, hits }
}

/** 清空归纳缓存（测试与剧本变更后可调用） */
export function clearSummaryCache(): void {
  summaryCache.clear()
}
