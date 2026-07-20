/**
 * 斜杠命令 composable
 *
 * 负责两件事：
 * 1) `/` 补全菜单状态（根据输入过滤命令、键盘选择）。
 * 2) 命令分发执行——复用既有 composable（useChat/useThreads/useAgent/usePageContext/useSkills）。
 *
 * 纯 UI 侧的副作用（切任务模式、打开历史浮层）通过 handlers 回调交回调用方（ChatView）。
 */
import { ref, computed } from 'vue'
import type { Skill } from '../../core/types'
import {
  buildCommands,
  filterCommands,
  parseCommand,
  type CommandItem
} from '../commands/registry'
import { useSkills } from './useSkills'
import { useChat } from './useChat'
import { parseTarget, buildTranslatePrompt } from '../../core/translate/translate'
import { useThreads } from './useThreads'
import { useAgent } from './useAgent'
import { usePageContext } from './usePageContext'
import { dispatchRoute } from './useRouter'
import { requestActivePagePermission } from '../../core/browser/state'

/** UI 侧回调：命令执行时需要驱动 ChatView 的本地状态 */
export interface CommandHandlers {
  /** 进入/退出智能体任务模式 */
  setTaskMode: (on: boolean) => void
  /** 打开历史会话浮层 */
  openHistory: () => void
  /** 打开模型选择浮层（/model 命令，替代原底部配置栏的模型下拉） */
  openModelPicker: () => void
  /** 打开独立设置页（/设置 命令，替代原底部配置栏的齿轮按钮） */
  openSettings: () => void
  /** 需要用户补充参数时的提示（如 `/任务` 无目标） */
  notify: (msg: string) => void
}

/** 菜单是否展开 */
const menuOpen = ref(false)
/** 当前查询（触发菜单的 `/xxx` 片段） */
const menuQuery = ref('')
/** 菜单高亮项索引 */
const activeIndex = ref(0)
/** 全部命令（静态 + 技能） */
const commands = ref<CommandItem[]>([])

/** 当前过滤后的候选命令 */
const filtered = computed(() => filterCommands(menuQuery.value, commands.value))

/**
 * 加载命令列表（合并技能）。ChatView 挂载时调用一次。
 */
async function loadCommands(): Promise<void> {
  const { allSkills, load } = useSkills()
  await load()
  commands.value = buildCommands(allSkills.value as Skill[])
}

/**
 * 根据输入框内容更新补全菜单状态。
 * 规则：仅当整段输入以 `/` 开头且尚未包含空格时展示菜单（即正在敲首个命令词）。
 * @param value 输入框当前值
 */
function updateMenu(value: string): void {
  const v = value
  if (v.startsWith('/') && !/\s/.test(v)) {
    menuQuery.value = v
    menuOpen.value = filtered.value.length > 0
    if (activeIndex.value >= filtered.value.length) activeIndex.value = 0
  } else {
    menuOpen.value = false
  }
}

/** 关闭菜单 */
function closeMenu(): void {
  menuOpen.value = false
  activeIndex.value = 0
}

/** 菜单上移高亮 */
function moveUp(): void {
  if (!filtered.value.length) return
  activeIndex.value = (activeIndex.value - 1 + filtered.value.length) % filtered.value.length
}

/** 菜单下移高亮 */
function moveDown(): void {
  if (!filtered.value.length) return
  activeIndex.value = (activeIndex.value + 1) % filtered.value.length
}

/** 当前高亮命令 */
function activeCommand(): CommandItem | null {
  return filtered.value[activeIndex.value] ?? null
}

/**
 * 尝试把输入作为命令执行。
 * @param input 输入框原始文本
 * @param handlers ChatView 提供的 UI 回调
 * @returns true 表示已作为命令处理（调用方应清空输入且不再走普通发送）；false 表示非命令
 */
async function runInput(input: string, handlers: CommandHandlers): Promise<boolean> {
  const parsed = parseCommand(input, commands.value)
  if (!parsed) return false
  await dispatch(parsed.item, parsed.arg, handlers)
  return true
}

/**
 * 执行一条命令
 * @param item 命令项
 * @param arg 参数文本（命令词之后的内容）
 * @param handlers UI 回调
 */
async function dispatch(item: CommandItem, arg: string, handlers: CommandHandlers): Promise<void> {
  const { summarizePage, runSkill, send } = useChat()
  const { attachPage, pageError } = usePageContext()
  const { allSkills } = useSkills()
  const { createThread } = useThreads()

  switch (item.kind) {
    case 'summarize':
      await summarizePage()
      break

    case 'read': {
      const content = await attachPage()
      if (!content) handlers.notify(pageError.value ?? '无法读取当前网页')
      else handlers.notify('已附加当前网页内容')
      break
    }

    case 'skill': {
      const skill = allSkills.value.find((s) => s.id === item.skillId)
      if (!skill) {
        handlers.notify('技能不存在')
        break
      }
      await runSkill(skill)
      break
    }

    case 'translate': {
      const { target, body } = parseTarget(arg)
      // 有正文：直接翻译该正文（默认中文，措辞点明则按指定语言）
      if (body) {
        await send(buildTranslatePrompt(body, target))
        break
      }
      // 无正文（含只填了「译成英文」这类纯语言指令的情况）：回退到译网页选中文本
      const skill = allSkills.value.find((s) => s.id === item.skillId)
      if (!skill) {
        handlers.notify('技能不存在')
        break
      }
      await runSkill(skill)
      break
    }

    case 'task':
      handlers.setTaskMode(true)
      if (arg) {
        // 手势入口预申请当前页权限（任务循环内手势已过期）
        void requestActivePagePermission()
        const { currentThreadId } = useThreads()
        if (!currentThreadId.value) await createThread()
        const threadId = currentThreadId.value
        const { runTask } = useAgent()
        if (threadId) await runTask(arg, threadId)
      } else {
        handlers.notify('已切换到任务模式，请输入要执行的目标')
      }
      break

    case 'chat':
      handlers.setTaskMode(false)
      break

    case 'web':
    case 'knowledge':
      if (arg) {
        await dispatchRoute(arg, item.kind)
      } else {
        handlers.notify(item.kind === 'web' ? '请在 /联网 后输入要检索的问题' : '请在 /知识库 后输入要查询的问题')
      }
      break

    case 'new':
      await createThread()
      break

    case 'history':
      handlers.openHistory()
      break

    case 'model':
      handlers.openModelPicker()
      break

    case 'settings':
      handlers.openSettings()
      break

    default:
      // 兜底：未知类别按普通对话发送原文
      await send(item.trigger + (arg ? ` ${arg}` : ''))
  }
}

/** 斜杠命令 composable */
export function useCommands() {
  return {
    menuOpen,
    menuQuery,
    activeIndex,
    commands,
    filtered,
    loadCommands,
    updateMenu,
    closeMenu,
    moveUp,
    moveDown,
    activeCommand,
    runInput
  }
}
