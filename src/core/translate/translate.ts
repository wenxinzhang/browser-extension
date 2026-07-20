/**
 * 翻译能力纯函数
 *
 * 把用户的翻译请求（斜杠命令正文 / 自然语言）解析为「目标语言 + 待译正文」，
 * 并生成发给模型的翻译指令。纯逻辑、不碰 UI、不依赖 chrome，便于单测。
 * 默认目标语言为中文，用户在措辞里点明「译成 X」时按 X 覆盖。
 */

/** 默认目标语言（用户未指定时译成中文） */
export const DEFAULT_TARGET = '中文'

/** 目标语言解析结果 */
export interface ParsedTarget {
  /** 目标语言（默认中文） */
  target: string
  /** 剥离语言指令后的待译正文（可能为空，调用方决定回退） */
  body: string
}

/**
 * 匹配「(翻)译成/译为/翻成 + 语言」或「translate into/to + 语言」的指令片段。
 * 语言词取到空白、标点为止，限 1-8 字，避免把整句正文误当语言名。
 */
const TARGET_RE =
  /(?:翻译成|翻译为|译成|译为|翻成|译到)\s*([^\s，,：:。！!？?、；;]{1,8})|translate\s+(?:into|to)\s+([A-Za-z一-龥]{1,12})/i

/**
 * 从文本中解析目标语言，并剥离语言指令片段得到待译正文。
 * 未点明目标语言时回落到默认中文，正文即原文（去除首尾空白）。
 * @param text 待解析文本（斜杠命令正文或自然语言提取出的正文）
 */
export function parseTarget(text: string): ParsedTarget {
  const raw = text.trim()
  const m = TARGET_RE.exec(raw)
  if (!m) return { target: DEFAULT_TARGET, body: raw }
  const target = (m[1] ?? m[2] ?? DEFAULT_TARGET).trim() || DEFAULT_TARGET
  // 剥离命中的语言指令片段，剩余部分为正文（首尾多余标点/空白一并清理）
  const body = raw.replace(m[0], '').replace(/^[\s，,：:。、；;]+|[\s，,：:。、；;]+$/g, '').trim()
  return { target, body }
}

/**
 * 生成翻译指令：强约束模型只输出译文，不夹带解释或原文。
 * @param body 待译正文
 * @param target 目标语言（默认中文）
 */
export function buildTranslatePrompt(body: string, target: string = DEFAULT_TARGET): string {
  const lang = target.trim() || DEFAULT_TARGET
  return `请将下面的内容翻译成${lang}，只输出译文，不要任何解释或补充说明：\n\n${body.trim()}`
}

/** 自然语言翻译识别结果 */
export interface NaturalTranslate {
  /** 待译正文 */
  body: string
  /** 目标语言 */
  target: string
}

/**
 * 自然语言翻译触发前缀：句首出现「(帮我)翻译…」类措辞 + 冒号，冒号后为待译正文。
 * 严格要求冒号分隔；触发词与冒号间只允许「成/为+语言」或「这段/这句/一下/下面」等
 * 有限连接词，避免把「翻译是门学问」「翻译功能：我遇到问题」这类句子误判为翻译请求。
 */
const NATURAL_RE =
  /^\s*(?:请)?(?:帮我|帮忙|给我)?\s*(?:翻译|翻一下|translate)\s*(?:(?:成|为|into|to)\s*[^\s：:，,。]{1,12}|这段话|这段|这句|一下|下面这段|下面|这)?\s*[：:]\s*([\s\S]+)$/i

/**
 * 识别自然语言翻译请求。命中返回待译正文与目标语言，否则返回 null（交回意图路由）。
 * 目标语言从「冒号前的措辞」里解析（如「翻译成英文：xxx」），未点明则默认中文。
 * @param input 用户对话原文
 */
export function matchNaturalTranslate(input: string): NaturalTranslate | null {
  const m = NATURAL_RE.exec(input)
  if (!m) return null
  const body = m[1].trim()
  if (!body) return null
  // 目标语言只可能出现在冒号前的措辞中；对整句跑 parseTarget 取 target，正文用冒号后的 body
  const headEnd = input.search(/[：:]/)
  const head = headEnd >= 0 ? input.slice(0, headEnd) : ''
  const { target } = parseTarget(head)
  return { body, target }
}

