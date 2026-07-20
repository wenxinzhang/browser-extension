/**
 * 建议动作（chips）标记解析
 *
 * 模型在正文末尾用统一标记附加「后续建议动作」，形如：
 *   正文……
 *   @@SUGGESTIONS@@ 搜索最新进展 | 打开官网 | 换个话题
 * 本模块负责把标记从正文中剥离并解析出建议数组。标记只在「最后一行行首」
 * 才被识别，避免正文中偶然出现的标记字面文本（如用户问「这个标记是什么」）
 * 被误切割。
 */

/** 建议动作标记：模型在正文末尾以此标记附加后续动作，用 | 分隔 */
export const SUGGEST_MARKER = '@@SUGGESTIONS@@'

/** 最多展示的建议条数 */
const MAX_SUGGESTIONS = 4

/** 拆分结果：正文与建议动作 */
export interface SplitResult {
  /** 剥离标记后的可见正文 */
  content: string
  /** 解析出的建议动作（可能为空） */
  suggestions: string[]
}

/**
 * 定位标记：仅当标记位于「最后一行行首」（允许该行前导空白）时返回其起始下标，
 * 否则返回 -1。锚定末行可避免正文中途出现的同名字面串被误判为分割点。
 * @param raw 累计的模型原始输出
 */
function markerIndex(raw: string): number {
  const lineStart = raw.lastIndexOf('\n') + 1 // 无换行时为 0
  const lastLine = raw.slice(lineStart)
  const lead = lastLine.length - lastLine.trimStart().length
  return lastLine.trimStart().startsWith(SUGGEST_MARKER) ? lineStart + lead : -1
}

/**
 * 从已定位的标记处拆出正文与建议
 * @param raw 原始输出
 * @param idx 标记起始下标（markerIndex 的返回值，须 ≥ 0）
 */
function splitAt(raw: string, idx: number): SplitResult {
  const content = raw.slice(0, idx).trimEnd()
  const suggestions = raw
    .slice(idx + SUGGEST_MARKER.length)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_SUGGESTIONS)
  return { content, suggestions }
}

/**
 * 流式显示解析：末行出现完整标记则拆分；否则隐藏尾部可能的标记残段，避免标记逐字闪现
 *
 * 仅用于流式过程中的临时显示。尾部若恰是合法文本（如以 @ 结尾）会被短暂隐藏，
 * 下一个 token 到达即恢复，最终以 parseFinal 定稿，对落库结果无影响。
 * @param raw 当前累计的模型原始输出
 */
export function parseStream(raw: string): SplitResult {
  const idx = markerIndex(raw)
  if (idx >= 0) return splitAt(raw, idx)
  return { content: stripPartialMarker(raw), suggestions: [] }
}

/**
 * 定稿解析：流结束/中断后调用。末行有完整标记则拆分；否则原样返回正文（不做任何裁剪）
 *
 * 与 parseStream 的关键区别：不再隐藏「疑似标记残段」——此时不会再有后续 token，
 * 裁剪会永久吞掉合法结尾字符（如以 @ 结尾的邮箱）。
 * @param raw 模型最终完整输出（或中断时的部分输出）
 */
export function parseFinal(raw: string): SplitResult {
  const idx = markerIndex(raw)
  if (idx >= 0) return splitAt(raw, idx)
  return { content: raw, suggestions: [] }
}

/**
 * 隐藏正文末尾可能是标记前缀的残段（仅流式用）
 * @param text 当前累计（且末行未检出完整标记）的文本
 */
function stripPartialMarker(text: string): string {
  const max = Math.min(SUGGEST_MARKER.length - 1, text.length)
  for (let n = max; n > 0; n--) {
    if (text.endsWith(SUGGEST_MARKER.slice(0, n))) {
      return text.slice(0, text.length - n)
    }
  }
  return text
}
