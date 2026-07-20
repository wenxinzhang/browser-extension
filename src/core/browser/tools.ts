/**
 * 浏览器动作工具封装
 *
 * 把 actions.ts 的动作封装为统一 Tool 接口，供 Agent Loop / 执行智能体经
 * function calling 调用。每个工具声明参数 schema；点击类工具标记为潜在危险动作，
 * 供上层在开启确认时拦截。done 为终止工具。
 */
import type { Tool, ToolResult, AgentAction } from '../types'
import * as actions from './actions'

/** 潜在危险动作的工具名集合（提交/下单/删除多由点击触发） */
export const DANGEROUS_TOOLS = new Set(['click'])

/** 终止工具名 */
export const DONE_TOOL = 'done'

/** 导航目标 URL 中命中即视为高风险的关键词（支付/下单/删除/账户等敏感深链） */
const DANGEROUS_URL_KEYWORDS = [
  'checkout', 'payment', 'order', 'purchase',
  'delete', 'remove', 'logout', 'signout', 'unsubscribe',
  'transfer', 'withdraw', 'billing'
]

/**
 * 判断一个动作是否需要用户确认
 *
 * click 恒为高风险（提交/下单多由点击触发）；navigate/open_tab 仅当目标 URL
 * 命中支付/删除类敏感关键词时才需确认，避免普通导航被频繁打断。
 * @param action 智能体决定的动作
 */
export function isDangerousAction(action: AgentAction): boolean {
  if (DANGEROUS_TOOLS.has(action.name)) return true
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
    description: '向指定编号的输入框填写文本。敏感字段（如密码）会被拒绝。',
    parameters: {
      type: 'object',
      properties: {
        index: { type: 'number', description: '输入框元素编号' },
        text: { type: 'string', description: '要填写的文本' }
      },
      required: ['index', 'text']
    },
    execute: async (args) => toResult(await actions.inputText(num(args.index), str(args.text)))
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
