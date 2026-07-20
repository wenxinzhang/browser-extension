/**
 * 任务执行编排器（Executor）
 *
 * 多智能体编排：Planner 规划 → Navigator 逐步执行浏览器动作（think→act→observe）→
 * Navigator 产出结果后由 Validator 校验；未通过则带原因回到 Planner 重新规划。
 * 全程发出 TaskEvent 供 UI 渲染。支持暂停/继续/停止；危险动作在开启确认时经回调确认。
 */
import type {
  AgentAction, AgentStep, InteractiveElement, ModelConfig, PlaybookHit, Preferences, Tool
} from '../types'
import type { ToolDef } from '../llm'
import { newId } from '../util/id'
import { getBrowserState, formatBrowserStateSafe } from '../browser/state'
import { browserTools, isDangerousAction, DONE_TOOL } from '../browser/tools'
import { filterToolDefs, isToolEnabled, gateDecision, isNavigationAllowed } from '../tools/toolGate'
import { recordToolRun, executeWithGuards } from '../tools/toolRuntime'
import { getSecurityPolicy } from '../store/settings'
import { TaskEventBus } from './events'
import { MessageManager } from './messages'
import { NAVIGATOR_PROMPT, decideNavigatorAction } from './roles/navigator'
import { makePlan } from './roles/planner'
import { validateResult } from './roles/validator'
import { buildPlaybookInjection } from './playbook/match'
import { recordPlaybookOutcome } from './playbook/feedback'

/** 浏览器动作工具名 → Tool 映射（执行时按名查找） */
const TOOL_MAP: Map<string, Tool> = new Map(browserTools.map((t) => [t.name, t]))

/** 浏览器动作工具的 function calling 定义 */
const TOOL_DEFS: ToolDef[] = browserTools.map((t) => ({
  name: t.name,
  description: t.description,
  parameters: t.parameters
}))

/** 重新规划的最大轮数（每轮 = 一次 Planner + 一段 Navigator + 一次 Validator） */
const MAX_PLAN_ROUNDS = 4

/** 危险动作确认回调：返回是否允许执行 */
export type ConfirmFn = (action: AgentAction) => Promise<boolean>

/** 按智能体分配的模型（已解析为具体配置） */
export interface AgentModels {
  planner: ModelConfig
  navigator: ModelConfig
  validator: ModelConfig
}

/** Executor 运行选项 */
export interface RunOptions {
  /** 按智能体分配的模型 */
  models: AgentModels
  /** 用户偏好（最大步数、危险确认开关） */
  prefs: Preferences
  /** 危险动作确认回调（缺省则不拦截） */
  confirm?: ConfirmFn
}

/** 运行结果 */
export interface RunResult {
  status: 'done' | 'failed'
  result: string
  steps: AgentStep[]
}

/** Navigator 执行阶段的产出 */
interface NavigatorPhaseResult {
  /** 达成 done 时的结果文本；未产出结果为 null */
  result: string | null
  /** 是否因停止/失败而应立即终止整个任务 */
  aborted: boolean
  /** 终止原因（aborted 时有效） */
  abortReason?: string
}

/** 任务执行编排器 */
export class AgentExecutor {
  readonly bus = new TaskEventBus()
  private abort = new AbortController()
  private paused = false
  private resumeWaiters: Array<() => void> = []
  private steps: AgentStep[] = []
  /** 本次运行是否需危险动作确认（run 开始时从全局安全策略解析，回退偏好） */
  private confirmDangerous = true
  /** 最近一次 observe 抓到的可交互元素表（供危险动作判定按 index 解析被操作元素） */
  private lastElements: InteractiveElement[] = []
  /** 本次任务命中的剧本注入文本（规划前解析一次；无匹配为空，规划照常从零进行） */
  private playbookInjection = ''
  /** 本次任务被注入的剧本技能 ID（任务结束时据此记命中成功/失败反馈） */
  private injectedSkillIds: string[] = []
  /** 本次任务命中的剧本展示信息（供 UI 标注"参考剧本"；无命中为空） */
  private playbookHits: PlaybookHit[] = []

  /** 暂停执行（当前步跑完后停在下一步之前） */
  pause(): void {
    this.paused = true
  }

  /** 继续执行 */
  resume(): void {
    this.paused = false
    const waiters = this.resumeWaiters
    this.resumeWaiters = []
    for (const w of waiters) w()
  }

  /** 停止执行 */
  stop(): void {
    this.abort.abort()
    this.resume()
  }

  /** 已产生的步骤快照 */
  getSteps(): AgentStep[] {
    return [...this.steps]
  }

  /** 若处于暂停态则等待恢复 */
  private async waitIfPaused(): Promise<void> {
    if (!this.paused || this.abort.signal.aborted) return
    await new Promise<void>((resolve) => this.resumeWaiters.push(resolve))
  }

  /**
   * 执行一个动作对应的工具，返回结果文本与是否出错
   * @param action 智能体决定的动作
   */
  private async execAction(action: AgentAction): Promise<{ text: string; isError: boolean }> {
    const tool = TOOL_MAP.get(action.name)
    if (!tool) return { text: `未知动作：${action.name}`, isError: true }
    // 停用工具兜底拦截（done 为系统必需，恒可用）
    if (action.name !== DONE_TOOL && !isToolEnabled(action.name)) {
      return { text: `工具「${action.name}」已被停用，无法执行。`, isError: true }
    }
    // 域名白名单：导航类动作执行前校验目标域名在全局白名单内（白名单空则不限制）
    if (action.name === 'navigate' || action.name === 'open_tab') {
      const url = typeof action.params.url === 'string' ? action.params.url : ''
      const chk = isNavigationAllowed(url)
      if (!chk.allowed) {
        return { text: `已拦截导航：${chk.reason}`, isError: true }
      }
    }
    const startedAt = Date.now()
    try {
      // 经运行护栏（超时/重试）执行
      const r = await executeWithGuards(action.name, (s) => tool.execute(action.params, s), this.abort.signal)
      recordToolRun({
        toolId: action.name,
        source: '任务编排',
        agent: 'navigator',
        input: JSON.stringify(action.params),
        result: r.content,
        isError: Boolean(r.isError),
        durationMs: Date.now() - startedAt
      })
      return { text: r.content, isError: Boolean(r.isError) }
    } catch (e) {
      const msg = (e as Error)?.message ?? '未知错误'
      recordToolRun({
        toolId: action.name,
        source: '任务编排',
        agent: 'navigator',
        input: JSON.stringify(action.params),
        result: `动作执行异常：${msg}`,
        isError: true,
        durationMs: Date.now() - startedAt
      })
      return { text: `动作执行异常：${msg}`, isError: true }
    }
  }

  /**
   * 记录一个步骤并发出相应事件
   * @param step 步骤
   */
  private pushStep(step: AgentStep): void {
    this.steps.push(step)
    // 落定终态即通知 UI：planner/validator/navigator-done 不走 action-result，
    // 全靠此事件把步骤从"进行中"翻成 success/error（普通动作按 id 覆盖，幂等）。
    this.bus.emit({ type: 'step-end', step })
  }

  /**
   * 运行任务：多轮"规划 → 执行 → 校验"，未通过则带原因重新规划
   * @param taskPrompt 任务目标
   * @param opts 运行选项
   */
  async run(taskPrompt: string, opts: RunOptions): Promise<RunResult> {
    const mgr = new MessageManager(NAVIGATOR_PROMPT, taskPrompt)
    let failureReason = ''

    // 危险动作确认以全局安全策略为准（getSecurityPolicy 内部会在策略未设置时回退偏好，
    // 保证与既有 prefs.confirmDangerousActions 行为向后兼容）；读取失败则回退 opts.prefs
    try {
      this.confirmDangerous = (await getSecurityPolicy()).confirmDangerousActions
    } catch {
      this.confirmDangerous = opts.prefs.confirmDangerousActions
    }

    // 规划前解析一次剧本注入：命中相似任务的已验证经验则注入 Planner，助其首轮出对计划、
    // 少走弯路。best-effort——无匹配/失败均为空，规划照常从零进行（零回归）。
    try {
      const injection = await buildPlaybookInjection(taskPrompt, this.abort.signal)
      this.playbookInjection = injection?.text ?? ''
      this.injectedSkillIds = injection?.skillIds ?? []
      this.playbookHits = injection?.hits ?? []
    } catch {
      this.playbookInjection = ''
      this.injectedSkillIds = []
      this.playbookHits = []
    }
    // UI 通知与注入状态解耦：emit 独立包 try，listener 抛错不得回滚已算好的注入
    // （否则 Planner 拿不到经验、injectedSkillIds 被清空致 finish() 漏记反馈）。
    // 命中才发（任务级，规划开始前）；无命中不发事件。
    if (this.playbookHits.length) {
      try {
        this.bus.emit({ type: 'playbook-hit', hits: this.playbookHits })
      } catch {
        // UI 通知失败静默，不影响核心注入与反馈
      }
    }

    for (let round = 0; round < MAX_PLAN_ROUNDS; round++) {
      if (this.abort.signal.aborted) return this.finish('failed', '任务已停止')

      // 规划阶段
      const planned = await this.runPlanner(taskPrompt, failureReason, opts)
      if (planned.aborted) return this.finish('failed', planned.abortReason ?? '任务已停止')
      mgr.add('user', `[当前计划]\n${planned.result}`)

      // 执行阶段（Navigator 逐步操作，直至 done 或步数耗尽）
      const phase = await this.runNavigatorPhase(mgr, opts)
      if (phase.aborted) return this.finish('failed', phase.abortReason ?? '任务已停止')

      if (phase.result === null) {
        // 本轮未产出结果（步数耗尽）：交由下一轮重新规划
        failureReason = '上一轮在限定步数内未能完成任务，请调整思路。'
        continue
      }

      // 校验阶段
      const validation = await this.runValidator(taskPrompt, phase.result, opts)
      if (validation.aborted) return this.finish('failed', validation.abortReason ?? '任务已停止')
      if (validation.passed) return this.finish('done', phase.result)

      // 未通过：带原因重新规划
      failureReason = `上一轮结果未通过校验，原因：${validation.reason}`
      mgr.add('user', `[校验未通过] ${validation.reason}`)
    }

    return this.finish('failed', '多轮规划后仍未完成任务，已终止。')
  }

  /**
   * 规划阶段：调用 Planner 产出计划并记录步骤
   * @param taskPrompt 任务目标
   * @param failureReason 上一轮失败原因（首轮为空）
   * @param opts 运行选项
   */
  private async runPlanner(
    taskPrompt: string,
    failureReason: string,
    opts: RunOptions
  ): Promise<{ result: string; aborted: boolean; abortReason?: string }> {
    await this.waitIfPaused()
    if (this.abort.signal.aborted) return { result: '', aborted: true }

    const stepId = newId()
    this.bus.emit({ type: 'step-start', stepId, agent: 'planner' })
    const stateText = await formatBrowserStateSafe()
    // 拼接规划上下文：页面状态 +（命中的剧本经验）+（上一轮失败原因）。
    // 剧本经验作为"已验证思路"供 Planner 优先参考；重规划时失败原因同在，Planner 自行权衡。
    const parts = [stateText]
    if (this.playbookInjection) parts.push(this.playbookInjection)
    if (failureReason) parts.push(`上一轮情况：${failureReason}`)
    const context = parts.join('\n\n')
    const plan = await makePlan(opts.models.planner, taskPrompt, context, this.abort.signal)
    if (this.abort.signal.aborted) return { result: '', aborted: true }

    this.bus.emit({ type: 'thinking', stepId, agent: 'planner', text: plan })
    this.pushStep({
      id: stepId, agent: 'planner', thinking: plan, status: 'success', createdAt: Date.now()
    })
    return { result: plan, aborted: false }
  }

  /**
   * 校验阶段：调用 Validator 判定并记录步骤
   * @param taskPrompt 任务目标
   * @param result 执行结果
   * @param opts 运行选项
   */
  private async runValidator(
    taskPrompt: string,
    result: string,
    opts: RunOptions
  ): Promise<{ passed: boolean; reason: string; aborted: boolean; abortReason?: string }> {
    await this.waitIfPaused()
    if (this.abort.signal.aborted) return { passed: false, reason: '', aborted: true }

    const stepId = newId()
    this.bus.emit({ type: 'step-start', stepId, agent: 'validator' })
    const v = await validateResult(opts.models.validator, taskPrompt, result, this.abort.signal)
    if (this.abort.signal.aborted) return { passed: false, reason: '', aborted: true }

    const text = `${v.passed ? '通过' : '未通过'}：${v.reason}`
    this.bus.emit({ type: 'thinking', stepId, agent: 'validator', text })
    this.pushStep({
      id: stepId, agent: 'validator', thinking: text,
      status: v.passed ? 'success' : 'error', createdAt: Date.now()
    })
    return { passed: v.passed, reason: v.reason, aborted: false }
  }

  /**
   * observe：读取当前浏览器状态并注入上下文。
   *
   * 读不到不致命——当前页可能是浏览器内部页/扩展页/未授权页，但任务往往正是要用
   * navigate/open_tab 离开它。此时注入引导而非终止，让 Navigator 继续决策
   * （导航后新页成为活动页，下一步 observe 自愈；上层 maxSteps 兜底防空转）。
   * @param mgr 任务上下文消息管理器
   */
  private async observeState(mgr: MessageManager): Promise<void> {
    try {
      const state = await getBrowserState()
      // 保存本步元素表，供危险动作判定按 index 解析被操作元素（页面每步重抓，编号仅本步有效）
      this.lastElements = state.elements
      mgr.addBrowserState(state)
    } catch (e) {
      // 读不到页面状态：清空上一步元素表，避免用陈旧编号误判危险动作
      this.lastElements = []
      const msg = (e as Error)?.message ?? '未知错误'
      mgr.add(
        'user',
        `[当前页状态不可读] ${msg}\n` +
          '当前标签页可能是浏览器内部页/扩展页或尚未授权，无法读取或在页内操作。' +
          '若任务需要访问某网页，请调用 open_tab 或 navigate 打开目标网址；' +
          '无需读取本页的动作（如打开网址）可直接执行；任务已达成则调用 done。'
      )
    }
  }

  /**
   * 执行阶段：Navigator 逐步操作浏览器，直至 done 或达到最大步数
   * @param mgr 任务上下文消息管理器
   * @param opts 运行选项
   */
  private async runNavigatorPhase(
    mgr: MessageManager,
    opts: RunOptions
  ): Promise<NavigatorPhaseResult> {
    const maxSteps = Math.max(1, opts.prefs.maxSteps)

    for (let i = 0; i < maxSteps; i++) {
      await this.waitIfPaused()
      if (this.abort.signal.aborted) return { result: null, aborted: true, abortReason: '任务已停止' }

      // observe：读取当前浏览器状态（读不到时注入引导而非终止，详见 observeState）
      await this.observeState(mgr)

      const stepId = newId()
      this.bus.emit({ type: 'step-start', stepId, agent: 'navigator' })

      // think：执行智能体决定下一步动作（过滤掉被「工具权限」页停用的工具；done 为系统必需恒可用）
      const availableDefs = filterToolDefs(TOOL_DEFS)
      const decision = await decideNavigatorAction(opts.models.navigator, mgr.toMessages(), availableDefs, this.abort.signal)
      if (this.abort.signal.aborted) return { result: null, aborted: true, abortReason: '任务已停止' }
      this.bus.emit({ type: 'thinking', stepId, agent: 'navigator', text: decision.thinking })

      if (!decision.action) {
        this.pushStep({
          id: stepId, agent: 'navigator', thinking: decision.thinking,
          status: 'error', result: '未产出可执行动作', createdAt: Date.now()
        })
        mgr.add('assistant', decision.thinking || '(无动作)')
        mgr.add('user', '你没有调用任何工具。请调用一个浏览器动作工具来推进任务，或在完成时调用 done。')
        continue
      }

      const action = decision.action
      if (action.name === DONE_TOOL) {
        const result = typeof action.params.result === 'string' ? action.params.result : decision.thinking
        this.pushStep({
          id: stepId, agent: 'navigator', thinking: decision.thinking,
          action, result, status: 'success', createdAt: Date.now()
        })
        return { result: result || '任务已完成', aborted: false }
      }

      // 门禁判定：合并「工具风险×安全策略门槛」与「硬编码危险动作(click/敏感URL)」两处来源。
      // 需确认的动作在开启确认时经回调征询用户；需审批但无确认回调可用时，安全起见直接拦截。
      const gate = gateDecision(action.name)
      // 按 index 解析被操作元素（click/input_text 用），让危险判定看得见元素语义
      const idx = typeof action.params.index === 'number' ? action.params.index : Number(action.params.index)
      const targetEl = Number.isFinite(idx) ? this.lastElements.find((e) => e.index === idx) ?? null : null
      const dangerous = isDangerousAction(action, targetEl)
      const needsGate = gate.needsConfirmation || (this.confirmDangerous && dangerous)
      if (needsGate) {
        if (opts.confirm) {
          const reason = gate.needsApproval
            ? `需审批的高风险操作（${gate.riskLevel}）：${action.name}`
            : `即将执行高风险操作（${gate.riskLevel}）：${action.name}`
          this.bus.emit({ type: 'ask-user', stepId, reason })
          const ok = await opts.confirm(action)
          if (!ok) return { result: null, aborted: true, abortReason: '用户取消了高风险操作' }
          if (this.abort.signal.aborted) return { result: null, aborted: true, abortReason: '任务已停止' }
        } else if (gate.needsApproval) {
          // 无确认回调却需审批：不静默放行，拦截该动作
          return { result: null, aborted: true, abortReason: `工具「${action.name}」需人工审批，但当前无审批入口，已拦截。` }
        }
      }

      // act：执行动作
      this.bus.emit({ type: 'action', stepId, action })
      const outcome = await this.execAction(action)
      this.bus.emit({ type: 'action-result', stepId, result: outcome.text, isError: outcome.isError })

      this.pushStep({
        id: stepId, agent: 'navigator', thinking: decision.thinking,
        action, result: outcome.text, status: outcome.isError ? 'error' : 'success', createdAt: Date.now()
      })

      // observe 回灌：记录动作与结果供下一步决策
      mgr.add('assistant', `${decision.thinking}\n[动作] ${action.name}(${JSON.stringify(action.params)})`)
      mgr.add('user', `[动作结果] ${outcome.text}`)
    }

    // 步数耗尽，本轮未产出结果
    return { result: null, aborted: false }
  }

  /**
   * 收尾：发出完成/失败事件并返回结果
   * @param status 结束状态
   * @param result 结果或原因文本
   */
  private finish(status: 'done' | 'failed', result: string): RunResult {
    if (status === 'done') this.bus.emit({ type: 'task-done', result })
    else this.bus.emit({ type: 'task-failed', reason: result })
    // 给被注入的剧本记一次命中成功/失败（升降权/自动停用/按需精炼）。fire-and-forget：
    // best-effort 且不阻塞任务收尾；无注入剧本时 recordPlaybookOutcome 内部直接返回。
    if (this.injectedSkillIds.length) {
      void recordPlaybookOutcome(this.injectedSkillIds, status === 'done').catch(() => undefined)
    }
    return { status, result, steps: this.getSteps() }
  }
}

