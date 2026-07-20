/**
 * 内置技能
 *
 * 预设的一键技能：触发时按 context 附加页面/选中文本，并以 promptTemplate 作为指令发送。
 * 内置技能不可删除（builtin: true），用户可在此基础上自定义更多技能。
 */
import type { Skill } from '../types'

/** 首批内置技能 */
export const builtinSkills: Skill[] = [
  {
    id: 'builtin-summarize',
    name: '总结本页',
    icon: '📄',
    promptTemplate: '请总结当前网页的主要内容，提炼 3-6 条关键要点，简洁清晰。',
    context: 'page',
    builtin: true
  },
  {
    id: 'builtin-extract-points',
    name: '提取要点',
    icon: '✦',
    promptTemplate: '请从当前网页正文中提取关键信息，以要点列表形式呈现，覆盖核心事实与结论。',
    context: 'page',
    builtin: true
  },
  {
    id: 'builtin-translate',
    name: '翻译选中',
    icon: '🌐',
    promptTemplate: '请将用户选中的文本翻译成中文，只输出译文，不要任何解释或补充说明。',
    context: 'selection',
    builtin: true
  },
  {
    id: 'builtin-explain',
    name: '解释选中',
    icon: '💡',
    promptTemplate: '请解释用户选中文本的含义，必要时补充背景，用通俗中文说明。',
    context: 'selection',
    builtin: true
  }
]
