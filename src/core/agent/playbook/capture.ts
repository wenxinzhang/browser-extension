/**
 * 任务剧本 —— 捕获（成功任务 → 待确认剧本草稿）
 *
 * 任务经 Validator 通过（task-done）后，从 Planner 计划与 Navigator 动作序列中抽取
 * 【泛化意图 + 高层计划 + 动作要点 + 触发关键词】，一次结构化 JSON 模型调用完成
 * （仿 memorySuggestions 的 prompt/解析范式）。抽取时要求模型剥离 DOM 编号与具体个例值，
 * 只沉淀可复用的思路模式；入库前过 scanSecrets 兜底，命中疑似凭据则丢弃来源样例。
 *
 * 产出存入 pendingPlaybooks 表（待确认），不直接进技能列表——用户在 Skills 管理台审阅后
 * 才启用为 workflow 类技能。纯函数（摘要组装/JSON 解析/关键词清洗）导出供单测。
 */
import type { AgentStep, PendingPlaybook } from '../../types'
import { newId } from '../../util/id'
import { scanSecrets } from '../../memory/memoryCore'
import { listPendingPlaybooks, putPendingPlaybook } from '../../store/db'
import { AUTO_ENABLE_HITS, isPromotable, promotePending } from './promote'

/** 抽取的剧本草稿（模型产出，未入库前的中间结构） */
export interface PlaybookDraft {
  intent: string
  planSteps: string[]
  actionHints: string[]
  keywords: string[]
}

/** 抽取系统提示：要求输出严格 JSON 对象，并做泛化去个例 */
const CAPTURE_PROMPT = `你是任务经验提炼助手。给定一次"已成功完成"的浏览器自动化任务（含目标、规划思路、实际动作序列），请把它提炼成一条可复用的"任务剧本"，供以后遇到同类任务时参考。

要求：
- intent：一句话概括这类任务的泛化意图（不含具体个例值，如把"搜索182集火影"抽象成"在视频站搜索并播放指定视频"）。
- planSteps：3~6 条高层计划步骤，泛化、面向"该做什么"，不要出现 DOM 元素编号、具体网址参数或个例关键词。
- actionHints：1~4 条动作要点经验（如"搜索优先用 input_text 且 submit=true"），帮助以后少走弯路。
- keywords：2~6 个触发关键词，用于以后匹配同类任务（用泛化的类别词，不要具体个例值）。

严格输出单个 JSON 对象，不要输出 JSON 以外任何文字：
{"intent":"...","planSteps":["...","..."],"actionHints":["..."],"keywords":["...","..."]}`

/** 单条文本压成单行并截断，避免摘要过长 */
function oneLine(text: string, max = 200): string {
  const s = (text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max)}…` : s
}

/**
 * 把任务步骤压成给模型的摘要文本：Planner 思路 + Navigator 动作序列。
 * 只取有信息量的步骤，动作只保留名称与关键参数意图（不逐字带入可能含个例的完整参数）。
 * @param taskPrompt 任务目标原文
 * @param steps 任务全部步骤
 */
export function buildStepsDigest(taskPrompt: string, steps: AgentStep[]): string {
  const plans = steps
    .filter((s) => s.agent === 'planner' && s.thinking.trim())
    .map((s) => oneLine(s.thinking, 400))
  const actions = steps
    .filter((s) => s.agent === 'navigator' && s.action)
    .map((s) => {
      const a = s.action!
      const intent = oneLine(s.thinking, 80)
      return `- ${a.name}（${intent}）`
    })

  const parts: string[] = [`任务目标：${oneLine(taskPrompt, 300)}`]
  if (plans.length) parts.push(`规划思路：\n${plans.map((p) => `· ${p}`).join('\n')}`)
  if (actions.length) parts.push(`实际动作序列：\n${actions.join('\n')}`)
  return parts.join('\n\n')
}

/**
 * 判断任务步骤是否值得沉淀：需至少有一段规划或一个成功动作。
 * @param steps 任务全部步骤
 */
export function isWorthCapturing(steps: AgentStep[]): boolean {
  const hasPlan = steps.some((s) => s.agent === 'planner' && s.thinking.trim())
  const hasAction = steps.some((s) => s.agent === 'navigator' && s.action && s.status === 'success')
  return hasPlan && hasAction
}

/** 把任意值规整为去空、去重、截断后的字符串数组 */
function toStringList(value: unknown, maxItems: number, maxLen = 160): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of value) {
    const s = oneLine(typeof v === 'string' ? v : String(v ?? ''), maxLen)
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
    if (out.length >= maxItems) break
  }
  return out
}

/** 清洗关键词：小写化去重、去空、限量（匹配用，泛化类别词） */
export function cleanKeywords(value: unknown): string[] {
  return toStringList(value, 6, 40)
}

/** 关键词归一：小写、去空、去重（供相似度比对） */
function normKeywords(list: string[]): string[] {
  const seen = new Set<string>()
  for (const k of list) {
    const s = (k ?? '').toLowerCase().trim()
    if (s) seen.add(s)
  }
  return [...seen]
}

/**
 * 判定两条剧本是否"同类"的关键词重合阈值（Jaccard，交集/并集）。
 * 取 0.5：捕获出的是泛化类别词、词数少，同类任务共享半数词即应视为同类
 * （如「搜索/百度/关键词」与「搜索/百度/检索」共享 2 词 → 0.5）。合并只作用于
 * 待确认草稿（用户仍会审阅），跳过只针对已启用正式剧本，误判成本低，故取较宽松阈值。
 */
export const DEDUP_SIMILARITY = 0.5

/**
 * 两组关键词的 Jaccard 相似度（交集/并集，纯函数）。
 * 任一为空返回 0（无关键词无法判同类，宁可新增也不误合并）。
 * @param a 关键词组 A
 * @param b 关键词组 B
 */
export function keywordSimilarity(a: string[], b: string[]): number {
  const sa = normKeywords(a)
  const sb = normKeywords(b)
  if (sa.length === 0 || sb.length === 0) return 0
  const setB = new Set(sb)
  let inter = 0
  for (const k of sa) if (setB.has(k)) inter += 1
  const union = new Set([...sa, ...sb]).size
  return union === 0 ? 0 : inter / union
}

/**
 * 把新草稿的关键词并入已有待确认草稿（并集、限量），产出更新后的 PendingPlaybook。
 * 只扩关键词、刷新 createdAt 使其在待确认列表靠前；意图/步骤/要点保持已有的稳定值。
 * 原草稿缺来源样例而新捕获有时，补上样例便于审阅。
 * @param existing 已有待确认草稿
 * @param draft 本次抽取的新草稿
 * @param sourceExample 本次来源样例（已脱敏；可空）
 */
export function mergeIntoPending(
  existing: PendingPlaybook,
  draft: PlaybookDraft,
  sourceExample?: string
): PendingPlaybook {
  const keywords = cleanKeywords([...existing.keywords, ...draft.keywords])
  return {
    ...existing,
    keywords,
    sourceExample: existing.sourceExample ?? sourceExample,
    // 命中次数 +1（旧数据缺省视为已有 1 次）；达阈值触发自动转正
    hitCount: (existing.hitCount ?? 1) + 1,
    createdAt: Date.now()
  }
}

/**
 * 解析模型返回的剧本 JSON（容错：剥离代码围栏，截取首个 JSON 对象；失败返回 null）。
 * @param raw 模型完整输出
 */
export function parseCaptureJson(raw: string): PlaybookDraft | null {
  const cleaned = (raw ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
  const intent = oneLine(typeof obj.intent === 'string' ? obj.intent : '', 160)
  const planSteps = toStringList(obj.planSteps, 6, 200)
  const actionHints = toStringList(obj.actionHints, 4, 200)
  const keywords = cleanKeywords(obj.keywords)
  // 意图与计划是剧本的最小必要信息，缺任一视为无效抽取
  if (!intent || planSteps.length === 0) return null
  return { intent, planSteps, actionHints, keywords }
}

/**
 * 调用当前激活模型抽取剧本草稿（无模型或调用失败/解析失败时返回 null，绝不抛出）。
 * 模型解析链与聊天/任务/记忆建议一致（resolveActiveModel）。
 * @param digest buildStepsDigest 产出的任务摘要
 * @param signal 中断信号
 */
async function extractDraft(digest: string, signal?: AbortSignal): Promise<PlaybookDraft | null> {
  try {
    const { getModels, getPreferences, resolveActiveModel } = await import('../../store/settings')
    const [models, prefs] = await Promise.all([getModels(), getPreferences()])
    const model = resolveActiveModel(models, prefs.activeModelId)
    if (!model) return null

    const { chat } = await import('../../llm')
    const now = Date.now()
    const reqMessages = [
      { id: newId(), role: 'system' as const, content: CAPTURE_PROMPT, createdAt: now },
      { id: newId(), role: 'user' as const, content: digest, createdAt: now }
    ]
    let text = ''
    for await (const delta of chat(model, reqMessages, { signal })) {
      if (delta.content) text += delta.content
    }
    return parseCaptureJson(text)
  } catch {
    return null
  }
}

/**
 * 从一次成功任务捕获剧本草稿并存入待确认表。
 *
 * 全程 best-effort：不值得沉淀、无模型、抽取失败、疑似含凭据均安静返回 null，
 * 绝不影响主任务流程。入库前对 intent/计划/要点/样例整体过 scanSecrets 兜底，
 * 命中则先剔除来源样例重试；仍命中说明泛化内容本身带凭据，放弃沉淀。
 *
 * @param taskPrompt 任务目标原文
 * @param steps 任务全部步骤
 * @param taskId 来源任务 ID（可空）
 * @param signal 中断信号
 * @returns 已入库的待确认剧本；未沉淀时为 null
 */
export async function captureFromTask(
  taskPrompt: string,
  steps: AgentStep[],
  taskId?: string,
  signal?: AbortSignal
): Promise<PendingPlaybook | null> {
  if (!isWorthCapturing(steps)) return null

  const digest = buildStepsDigest(taskPrompt, steps)
  const draft = await extractDraft(digest, signal)
  if (!draft) return null

  // 来源样例仅供审阅参考，脱敏截断；若整体命中疑似凭据，先去掉样例
  let sourceExample: string | undefined = oneLine(taskPrompt, 200)
  const scanText = (ex?: string): string =>
    [draft.intent, ...draft.planSteps, ...draft.actionHints, ...draft.keywords, ex ?? '']
      .join('\n')
  if (scanSecrets(scanText(sourceExample)).length) {
    sourceExample = undefined
    // 去掉样例后仍命中：泛化内容本身带疑似凭据，放弃沉淀（宁缺毋泄）
    if (scanSecrets(scanText(undefined)).length) return null
  }

  // 去重合并（best-effort，任何失败退回"直接新增"，保证不劣于原行为）：
  // - 与已启用同类剧本高度相似 → 不再沉淀草稿（正式剧本已存在，避免噪音）
  // - 与已有待确认草稿高度相似 → 并入那条（并关键词、刷新时间），不新增
  try {
    const dedup = await dedupAgainstExisting(draft)
    if (dedup.skip) return null
    if (dedup.mergeInto) {
      const merged = mergeIntoPending(dedup.mergeInto, draft, sourceExample)
      // 达阈值且过质量门槛：自动转正为已启用技能（转正成功则删草稿、不再返回草稿）。
      // best-effort——转正失败则退回保存草稿，下次同类成功再试。
      if ((merged.hitCount ?? 1) >= AUTO_ENABLE_HITS && isPromotable(merged)) {
        const promoted = await promotePending(merged)
        if (promoted) return null
      }
      await putPendingPlaybook(merged)
      return merged
    }
  } catch {
    // 比对失败：继续走下方新增，等价于未加去重的原行为
  }

  const item: PendingPlaybook = {
    id: newId(),
    intent: draft.intent,
    planSteps: draft.planSteps,
    actionHints: draft.actionHints,
    keywords: draft.keywords,
    sourceExample,
    sourceTaskId: taskId,
    status: 'pending',
    hitCount: 1,
    createdAt: Date.now()
  }
  try {
    await putPendingPlaybook(item)
  } catch {
    return null
  }
  return item
}

/** 去重比对结果：skip=跳过沉淀；mergeInto=并入的已有待确认草稿；都空则新增 */
interface DedupResult {
  skip: boolean
  mergeInto?: PendingPlaybook
}

/**
 * 拿新草稿与「已启用 workflow 剧本」「已有待确认草稿」比对关键词相似度。
 * 命中已启用剧本 → skip（正式剧本已覆盖）；命中待确认草稿 → 返回该草稿供合并。
 * best-effort：读取失败抛出由调用方兜底为"新增"。
 * @param draft 本次抽取的新草稿
 */
async function dedupAgainstExisting(draft: PlaybookDraft): Promise<DedupResult> {
  // 已启用 workflow 剧本：命中即认为正式剧本已覆盖，不再沉淀草稿
  const { list } = await import('../../skills/skillService')
  const skills = await list()
  const enabled = skills.filter((s) => s.enabled && s.category === 'workflow' && s.playbook)
  for (const s of enabled) {
    const kw = s.triggerRules?.keywords ?? []
    if (keywordSimilarity(draft.keywords, kw) >= DEDUP_SIMILARITY) return { skip: true }
  }
  // 已有待确认草稿：命中最相似的一条并入
  const pendings = await listPendingPlaybooks()
  let best: PendingPlaybook | undefined
  let bestSim = DEDUP_SIMILARITY
  for (const p of pendings) {
    if (p.status !== 'pending') continue
    const sim = keywordSimilarity(draft.keywords, p.keywords)
    if (sim >= bestSim) {
      bestSim = sim
      best = p
    }
  }
  return { skip: false, mergeInto: best }
}
