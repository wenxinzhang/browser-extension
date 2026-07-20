/**
 * 斜杠命令注册表
 *
 * 把原先「功能触发按钮」（总结/读取/提取/翻译/解释/任务/新建/历史等）统一成 `/命令`。
 * 注册表只描述命令元数据；真正的执行分发在 ChatView 中完成（那里持有各 composable 与 UI 状态）。
 * 内置命令为静态项；用户自定义技能动态生成为 `/<技能名>` 命令。
 */
import type { Skill } from '../../core/types'
import { builtinSkills } from '../../core/skills/builtin'

/** 命令类别（ChatView 按此做类型安全分发） */
export type CommandKind =
  | 'summarize' // 总结本页
  | 'read' // 读取本页
  | 'skill' // 触发某个技能（含内置提取/解释与自定义技能）
  | 'translate' // 翻译：带正文直译（默认中文），无正文回退译网页选中文本
  | 'task' // 智能体任务
  | 'chat' // 切回对话
  | 'web' // 联网检索（强制 web 车道）
  | 'knowledge' // 知识库检索（强制 knowledge 车道）
  | 'new' // 新建会话
  | 'history' // 历史会话
  | 'model' // 选择当前模型（替代原底部配置栏的模型下拉）
  | 'settings' // 打开独立设置页

/** 一条命令项 */
export interface CommandItem {
  /** 唯一 id：内置用 kind 或 kind:xxx，技能用 skill:<skillId> */
  id: string
  /** 命令类别 */
  kind: CommandKind
  /** 主触发词（含斜杠），如 "/总结本页" */
  trigger: string
  /** 别名触发词（含斜杠），如 ["/summarize"] */
  aliases: string[]
  /** 菜单展示名 */
  label: string
  /** 简短说明（菜单副文案 / title） */
  hint: string
  /** 触发后是否需要继续输入参数（补全触发词后不立即执行） */
  takesArg?: boolean
  /** 技能类命令关联的技能 id */
  skillId?: string
}

/** 内置静态命令（与页面/会话动作一一对应） */
const STATIC_COMMANDS: CommandItem[] = [
  {
    id: 'summarize',
    kind: 'summarize',
    trigger: '/总结本页',
    aliases: ['/summarize', '/总结'],
    label: '总结本页',
    hint: '读取并总结当前网页要点'
  },
  {
    id: 'read',
    kind: 'read',
    trigger: '/读取本页',
    aliases: ['/read', '/读取'],
    label: '读取本页',
    hint: '把当前网页内容附加到对话'
  },
  {
    id: 'skill:builtin-extract-points',
    kind: 'skill',
    skillId: 'builtin-extract-points',
    trigger: '/提取要点',
    aliases: ['/extract', '/要点'],
    label: '提取要点',
    hint: '从当前网页提取关键信息'
  },
  {
    id: 'translate',
    kind: 'translate',
    // 无参时回退到「译网页选中文本」，仍复用该内置技能
    skillId: 'builtin-translate',
    trigger: '/翻译',
    aliases: ['/translate'],
    label: '翻译',
    hint: '翻译后面的文字（默认中文）；不带文字则译网页选中',
    takesArg: true
  },
  {
    id: 'skill:builtin-explain',
    kind: 'skill',
    skillId: 'builtin-explain',
    trigger: '/解释',
    aliases: ['/explain'],
    label: '解释选中',
    hint: '解释网页中选中文本的含义'
  },
  {
    id: 'task',
    kind: 'task',
    trigger: '/任务',
    aliases: ['/task'],
    label: '智能体任务',
    hint: '下达一句话目标，自动规划执行',
    takesArg: true
  },
  {
    id: 'chat',
    kind: 'chat',
    trigger: '/对话',
    aliases: ['/chat'],
    label: '切回对话',
    hint: '退出任务模式，回到普通问答'
  },
  {
    id: 'web',
    kind: 'web',
    trigger: '/联网',
    aliases: ['/web', '/搜索'],
    label: '联网检索',
    hint: '强制联网搜索后作答',
    takesArg: true
  },
  {
    id: 'knowledge',
    kind: 'knowledge',
    trigger: '/知识库',
    aliases: ['/kb', '/knowledge'],
    label: '知识库检索',
    hint: '强制查知识库后作答',
    takesArg: true
  },
  {
    id: 'new',
    kind: 'new',
    trigger: '/新建',
    aliases: ['/new'],
    label: '新建会话',
    hint: '开始一个新的对话'
  },
  {
    id: 'history',
    kind: 'history',
    trigger: '/历史',
    aliases: ['/history'],
    label: '历史会话',
    hint: '查看并切换过往会话'
  },
  {
    id: 'model',
    kind: 'model',
    trigger: '/model',
    aliases: ['/模型', '/切换模型'],
    label: '选择模型',
    hint: '切换本次对话使用的大模型'
  },
  {
    id: 'settings',
    kind: 'settings',
    trigger: '/设置',
    aliases: ['/settings', '/setting'],
    label: '打开设置',
    hint: '打开独立设置页配置模型与技能'
  }
]

/** 内置技能 id 集合（避免把已有静态命令的内置技能重复生成） */
const BUILTIN_SKILL_IDS = new Set(builtinSkills.map((s) => s.id))

/**
 * 合并静态命令与自定义技能命令
 * @param skills 全部技能（内置 + 自定义）
 */
export function buildCommands(skills: Skill[]): CommandItem[] {
  const skillCommands: CommandItem[] = skills
    // 内置提取/翻译/解释已由静态命令覆盖；这里只补「自定义技能」和未覆盖的内置技能（如总结另有静态项）
    .filter((s) => !BUILTIN_SKILL_IDS.has(s.id))
    // 管理台新建的「开发类」技能可能无 promptTemplate，不能作为聊天斜杠命令，过滤掉避免生成无效 /命令
    .filter((s) => s.promptTemplate.trim().length > 0)
    .map((s) => ({
      id: `skill:${s.id}`,
      kind: 'skill' as const,
      skillId: s.id,
      trigger: `/${s.name}`,
      aliases: [],
      label: s.name,
      hint: s.promptTemplate.slice(0, 40) || '自定义技能'
    }))
  return [...STATIC_COMMANDS, ...skillCommands]
}

/** 解析结果：命中的命令 + 其后参数文本 */
export interface ParsedCommand {
  item: CommandItem
  arg: string
}

/**
 * 把输入解析为命令（仅当以 `/` 开头且首词命中触发词/别名时）
 * @param input 原始输入文本
 * @param commands 当前命令列表
 * @returns 命中的命令与参数；未命中返回 null（按普通对话处理）
 */
export function parseCommand(input: string, commands: CommandItem[]): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed.startsWith('/')) return null
  const spaceIdx = trimmed.search(/\s/)
  const head = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase()
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim()
  const item = commands.find(
    (c) => c.trigger.toLowerCase() === head || c.aliases.some((a) => a.toLowerCase() === head)
  )
  return item ? { item, arg } : null
}

/**
 * 按输入前缀过滤命令，用于 `/` 补全菜单
 * @param query 触发菜单的查询（含或不含前导斜杠）
 * @param commands 当前命令列表
 */
export function filterCommands(query: string, commands: CommandItem[]): CommandItem[] {
  const q = query.replace(/^\//, '').trim().toLowerCase()
  if (!q) return commands
  return commands.filter((c) => {
    const hay = [c.trigger, c.label, ...c.aliases].join(' ').toLowerCase()
    return hay.includes(q)
  })
}
