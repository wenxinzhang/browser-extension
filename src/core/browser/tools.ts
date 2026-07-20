/**
 * 浏览器动作工具封装
 *
 * 把 actions.ts 的动作封装为统一 Tool 接口，供 Agent Loop / 执行智能体经
 * function calling 调用。每个工具声明参数 schema；点击类工具标记为潜在危险动作，
 * 供上层在开启确认时拦截。done 为终止工具。
 */
import type { Tool, ToolResult, AgentAction, InteractiveElement } from '../types'
import * as actions from './actions'

/** 终止工具名 */
export const DONE_TOOL = 'done'

/** 导航目标 URL 中命中即视为高风险的关键词（支付/下单/删除/账户等敏感深链） */
const DANGEROUS_URL_KEYWORDS = [
  'checkout', 'payment', 'order', 'purchase',
  'delete', 'remove', 'logout', 'signout', 'unsubscribe',
  'transfer', 'withdraw', 'billing'
]

/**
 * 元素文本命中即视为高风险的关键词（中英对照，小写子串匹配）。
 * 聚焦于真正有副作用的操作——支付/下单、删除/注销、转账/提现；
 * 刻意不含"搜索/提交/发送"等高频低危词，避免搜索、普通表单被频繁打断。
 */
const DANGEROUS_TEXT_KEYWORDS = [
  '购买', '下单', '订单', '支付', '付款', '结算', '充值', '转账', '提现', '打款', '确认收货',
  '删除', '移除', '清空', '注销', '解绑', '卸载', '退订', '退出登录',
  'checkout', 'payment', 'purchase', 'buy', 'place order', 'pay now',
  'subscribe', 'donate', 'transfer', 'withdraw',
  'delete', 'remove', 'uninstall', 'unsubscribe', 'deactivate', 'logout', 'sign out'
]

/**
 * 点击这些语义类型的元素只是聚焦/选择/切换，无副作用，恒视为安全。
 * （文本类输入、复选/单选、下拉、标签页）
 */
const BENIGN_CLICK_TYPES = new Set([
  'text', 'search', 'email', 'tel', 'url', 'number', 'password',
  'textarea', 'checkbox', 'radio', 'select', 'tab'
])

/** 元素文本是否命中高风险关键词（大小写不敏感） */
function textHitsDanger(text: string): boolean {
  const t = (text || '').toLowerCase()
  return DANGEROUS_TEXT_KEYWORDS.some((k) => t.includes(k))
}

/**
 * 判断一个动作是否需要用户确认（按被操作元素的语义，而非仅按动作类型）
 *
 * - click：文本框/复选/下拉/标签页等只聚焦或选择，恒安全；按钮/链接等仅当其文本
 *   命中支付/下单/删除类关键词时才需确认。无法定位被点元素（页面已变化）时保守判危险。
 * - input_text：仅"填完回车提交"（submit）才有副作用，是否危险取决于目标表单语义
 *   （搜索框安全、支付/删除表单危险）；不提交的纯填写恒安全。
 * - navigate/open_tab：仅当目标 URL 命中支付/删除类敏感关键词时才需确认。
 *
 * @param action 智能体决定的动作
 * @param element 被操作的可交互元素（按 index 解析；解析不到传 null/undefined）
 */
export function isDangerousAction(action: AgentAction, element?: InteractiveElement | null): boolean {
  if (action.name === 'click') {
    // 无法定位被点元素（页面已变化/越界）→ 不知点到什么，保守要求确认
    if (!element) return true
    // 纯聚焦/选择类元素无副作用；其余（按钮/链接/可点击块）看文本语义
    if (BENIGN_CLICK_TYPES.has(element.type)) return false
    return textHitsDanger(element.text)
  }
  if (action.name === 'input_text') {
    // 不提交（仅填写）无副作用；提交则等价于点提交按钮，按目标表单语义判定。
    // Boolean 与执行侧 Boolean(args.submit) 口径对齐，防非规范真值绕过确认却仍提交
    if (!Boolean(action.params.submit)) return false
    if (!element) return true
    return textHitsDanger(element.text)
  }
  if (action.name === 'navigate' || action.name === 'open_tab') {
    const url = typeof action.params.url === 'string' ? action.params.url.toLowerCase() : ''
    return DANGEROUS_URL_KEYWORDS.some((k) => url.includes(k))
  }
  return false
}

/** 把 ActionOutcome 转为 ToolResult */
function toResult(o: actions.ActionOutcome): ToolResult {
  return { content: o.content, isError: o.isError }
}

/** 数字参数安全取值 */
function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** 字符串参数安全取值 */
function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** 浏览器动作工具集合 */
export const browserTools: Tool[] = [
  {
    name: 'click',
    description: '点击当前页面上指定编号的可交互元素。编号来自浏览器状态中的可交互元素表。',
    parameters: {
      type: 'object',
      properties: { index: { type: 'number', description: '可交互元素编号' } },
      required: ['index']
    },
    execute: async (args) => toResult(await actions.click(num(args.index)))
  },
  {
    name: 'input_text',
    description:
      '向指定编号的输入框填写文本。敏感字段（如密码）会被拒绝。填搜索框时可将 submit 设为 true，填完自动回车提交，无需再找搜索按钮点击。',
    parameters: {
      type: 'object',
      properties: {
        index: { type: 'number', description: '输入框元素编号' },
        text: { type: 'string', description: '要填写的文本' },
        submit: { type: 'boolean', description: '填写后是否回车提交（搜索框场景建议 true）' }
      },
      required: ['index', 'text']
    },
    execute: async (args) =>
      toResult(await actions.inputText(num(args.index), str(args.text), Boolean(args.submit)))
  },
  {
    name: 'scroll',
    description: '向上或向下滚动当前页面一屏。',
    parameters: {
      type: 'object',
      properties: { direction: { type: 'string', enum: ['up', 'down'], description: '滚动方向' } },
      required: ['direction']
    },
    execute: async (args) =>
      toResult(await actions.scroll(str(args.direction) === 'up' ? 'up' : 'down'))
  },
  {
    name: 'navigate',
    description: '在当前标签页打开指定网址。',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: '目标网址' } },
      required: ['url']
    },
    execute: async (args) => toResult(await actions.navigate(str(args.url)))
  },
  {
    name: 'go_back',
    description: '当前标签页返回上一页。',
    parameters: { type: 'object', properties: {}, required: [] },
    execute: async () => toResult(await actions.goBack())
  },
  {
    name: 'open_tab',
    description: '在新标签页打开指定网址。',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: '目标网址' } },
      required: ['url']
    },
    execute: async (args) => toResult(await actions.openTab(str(args.url)))
  },
  {
    name: 'switch_tab',
    description: '切换到指定 ID 的标签页。',
    parameters: {
      type: 'object',
      properties: { tab_id: { type: 'number', description: '标签页 ID' } },
      required: ['tab_id']
    },
    execute: async (args) => toResult(await actions.switchTab(num(args.tab_id)))
  },
  {
    name: 'extract_content',
    description: '从当前页面提取正文内容，用于收集信息。',
    parameters: {
      type: 'object',
      properties: { goal: { type: 'string', description: '提取目标说明' } },
      required: []
    },
    execute: async (args) => toResult(await actions.extractContent(str(args.goal)))
  },
  {
    name: 'wait',
    description: '等待指定毫秒数（用于等页面加载），上限 10 秒。',
    parameters: {
      type: 'object',
      properties: { ms: { type: 'number', description: '等待毫秒数' } },
      required: ['ms']
    },
    execute: async (args) => toResult(await actions.wait(num(args.ms, 1000)))
  },
  {
    name: DONE_TOOL,
    description: '当任务已达成时调用，给出最终结果文本。这是结束任务的唯一方式。',
    parameters: {
      type: 'object',
      properties: { result: { type: 'string', description: '任务最终结果' } },
      required: ['result']
    },
    execute: async (args) => {
      const o = actions.done(str(args.result))
      return { content: o.content }
    }
  }
]
