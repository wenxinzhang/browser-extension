<!--
  对话主视图
  顶栏（标题 + 固定 + 关闭）+ 消息流 + 错误/提示 + 历史浮层 + 输入区（含 / 命令）+ 模型选择浮层。
  功能触发（总结/读取/提取/翻译/解释/任务/新建/历史/模型/设置）已改为 / 命令，见 useCommands。
  原底部配置栏已移除：模型切换走 /model 浮层、打开设置走 /设置 命令。
-->
<template>
  <div class="agent-sidebar">
    <!-- 顶部标题栏由浏览器原生侧栏提供，此处不再重复渲染 -->

    <!-- 历史会话浮层（由 /历史 命令唤起） -->
    <div v-if="showHistory" class="history-pop">
      <div class="history-head">
        <span>历史会话</span>
        <button class="history-close" type="button" aria-label="关闭历史" title="关闭" @click="showHistory = false">
          <CloseIcon :size="15" />
        </button>
      </div>
      <p v-if="threads.length === 0" class="history-empty">暂无历史会话</p>
      <ul v-else class="history-list">
        <li
          v-for="t in threads"
          :key="t.id"
          class="history-item"
          :class="{ active: t.id === currentThreadId }"
        >
          <button class="history-title" type="button" :title="t.title" @click="onSwitch(t.id)">{{ t.title }}</button>
          <button class="history-del" type="button" aria-label="删除会话" title="删除" @click="onRemove(t.id)">
            <CloseIcon :size="14" />
          </button>
        </li>
      </ul>
    </div>

    <!-- 任务执行视图：有任务时替换消息流 -->
    <TaskTimeline
      v-if="task"
      :task="task"
      :steps="steps"
      :playbook-hits="playbookHits"
      :running="running"
      :paused="paused"
      :pending-confirm="pendingConfirm"
      @pause="pause"
      @resume="resume"
      @stop="stopTask"
      @back="onBackFromTask"
      @confirm="resolveConfirm"
    />

    <!-- 消息流 -->
    <main v-else ref="scrollRef" class="message-area">
      <div v-if="messages.length === 0" class="chat-empty">
        <span class="chat-empty-logo">AG</span>
        <p class="chat-empty-desc">开始和智能体对话吧</p>
        <p class="chat-empty-tip">输入 <b>/</b> 唤起命令：总结本页、翻译、智能体任务…</p>
      </div>
      <MessageBubble
        v-for="(m, i) in messages"
        :key="m.id"
        :message="m"
        :can-regenerate="i === messages.length - 1 && !generating"
        :show-actions="!(generating && i === messages.length - 1)"
        :generating="generating"
        @regenerate="regenerate"
        @suggest="onSend"
      />
    </main>

    <!-- 错误 / 轻提示 -->
    <p v-if="chatError || taskError" class="chat-error" role="alert">{{ chatError || taskError }}</p>
    <p v-else-if="toast" class="chat-toast" role="status">{{ toast }}</p>

    <!-- 任务模式提示（由 /任务 进入，/对话 退出） -->
    <div v-if="taskMode && !running" class="mode-hint">
      <span>智能体任务模式：直接输入目标即可自动执行</span>
      <button type="button" @click="taskMode = false">退出</button>
    </div>

    <!-- 输入区 -->
    <Composer
      v-if="!running"
      :generating="generating"
      :placeholder="taskMode ? '用一句话下达任务，让智能体自动执行…' : ''"
      @send="onSend"
      @stop="stop"
      @tool="onTool"
    />

    <!-- 高风险工具确认（聊天路径）：达到确认门槛的工具执行前征询 -->
    <div v-if="pendingToolConfirm" class="tool-confirm" role="alertdialog">
      <p class="tc-text">
        {{ pendingToolConfirm.needsApproval ? '需审批的高风险工具' : '高风险工具' }}
        「{{ pendingToolConfirm.name }}」（{{ pendingToolConfirm.riskLevel }}）请求执行，是否放行？
      </p>
      <div class="tc-actions">
        <button type="button" class="tc-cancel" @click="resolveToolConfirm(false)">取消</button>
        <button type="button" class="tc-ok" @click="resolveToolConfirm(true)">放行</button>
      </div>
    </div>

    <!-- 模型选择浮层（由 /model 命令唤起，替代原底部配置栏的模型下拉） -->
    <ModelPicker v-if="showModelPicker" @close="showModelPicker = false" @notify="notify" />
  </div>
</template>

<script setup lang="ts">
  import { onMounted, ref, nextTick, watch } from 'vue'
  import MessageBubble from './MessageBubble.vue'
  import Composer from './Composer.vue'
  import ModelPicker from './ModelPicker.vue'
  import TaskTimeline from './TaskTimeline.vue'
  import { CloseIcon } from './icons'
  import { useThreads } from '../composables/useThreads'
  import { useChat } from '../composables/useChat'
  import { useRouter } from '../composables/useRouter'
  import { useAgent } from '../composables/useAgent'
  import { useCommands, type CommandHandlers } from '../composables/useCommands'
  import { useModels } from '../composables/useModels'
  import { requestActivePagePermission } from '../../core/browser/state'
  import { matchNaturalTranslate, buildTranslatePrompt } from '../../core/translate/translate'

  const { threads, currentThreadId, messages, loadThreads, createThread, switchThread, removeThread } =
    useThreads()
  const { generating, chatError, stop, regenerate, send, pendingToolConfirm, resolveToolConfirm } =
    useChat()
  const { route: routeInput } = useRouter()
  const {
    task, steps, playbookHits, running, paused, pendingConfirm, taskError,
    runTask, pause, resume, stop: stopTask, resolveConfirm, clearTask
  } = useAgent()
  const { loadCommands, runInput } = useCommands()
  // 侧栏启动即加载模型单例：底部配置栏移除后，这里是 useModels 的常驻加载入口，
  // 否则 models.value 为空、getActiveModel 恒为 null，聊天会误报"未选择模型"。
  const { loaded: modelsLoaded, load: loadModels } = useModels()

  /** 是否展开历史会话浮层 */
  const showHistory = ref(false)
  /** 是否展开模型选择浮层（/model 命令） */
  const showModelPicker = ref(false)
  /** 消息流滚动容器 */
  const scrollRef = ref<HTMLElement | null>(null)
  /** 输入模式：对话问答 / 智能体任务 */
  const taskMode = ref(false)
  /** 轻提示文案（命令反馈，如"已附加网页"） */
  const toast = ref<string | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  onMounted(async () => {
    const tasks: Promise<unknown>[] = [loadThreads(), loadCommands()]
    // 模型单例未加载时补加载（ModelPicker 打开也会 load，这里保证聊天路径先就绪）
    if (!modelsLoaded.value) tasks.push(loadModels())
    await Promise.all(tasks)
  })

  // 消息变化时滚动到底部：只跟踪条数与最后一条内容长度，避免每 token 重建全量文本
  watch(
    () => [messages.value.length, messages.value[messages.value.length - 1]?.content.length ?? 0],
    () => nextTick(scrollToBottom)
  )

  /** 滚动消息流到底部 */
  function scrollToBottom(): void {
    const el = scrollRef.value
    if (el) el.scrollTop = el.scrollHeight
  }

  /** 显示一条短暂轻提示 */
  function notify(msg: string): void {
    toast.value = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), 2500)
  }

  /** 命令执行所需的 UI 回调 */
  const handlers: CommandHandlers = {
    setTaskMode: (on) => (taskMode.value = on),
    openHistory: () => (showHistory.value = true),
    openModelPicker: () => (showModelPicker.value = true),
    openSettings,
    notify
  }

  /** 打开独立设置页（/设置 命令，替代原底部配置栏齿轮按钮） */
  function openSettings(): void {
    try {
      chrome.runtime.openOptionsPage()
    } catch {
      // 打开设置页失败时静默（极少见），不打断使用
    }
  }

  /**
   * 发送入口：先尝试作为 / 命令处理；非命令再按当前模式发送
   * @param text 输入文本
   */
  async function onSend(text: string): Promise<void> {
    // 在用户手势仍新鲜时立即预申请当前页 host 权限：意图路由要先 await 分类（最多 8s），
    // 会耗尽 Chrome 瞬态激活窗口（~5s），若推迟到分类后再申请则授权框弹不出来。
    // 尽力而为，被拒不阻断（真正需要时 read_page 会给出可操作提示）。
    void requestActivePagePermission()

    // 命令优先：命中则由 useCommands 分发执行
    if (await runInput(text, handlers)) return

    // 自然语言翻译：句首「(帮我)翻译…：正文」严格命中才拦截，默认译中文；
    // 未命中（含不带正文的句子）返回 null，继续走下方任务模式/意图路由，不误伤普通对话
    if (!taskMode.value) {
      const nt = matchNaturalTranslate(text)
      if (nt) {
        await send(buildTranslatePrompt(nt.body, nt.target))
        return
      }
    }

    if (taskMode.value) {
      // 任务模式是用户显式选择的 agent 覆盖：直接走任务，不经分类器
      if (!currentThreadId.value) await createThread()
      const threadId = currentThreadId.value
      if (threadId) await runTask(text, threadId)
      return
    }
    // 非命令、非任务模式：过意图路由自动分发到 chat/knowledge/web/agent
    await routeInput(text)
  }

  /** 多模态工具（文档/语音/图片）：能力未接入，提示即将支持 */
  function onTool(name: 'file' | 'mic' | 'image'): void {
    const label = name === 'file' ? '文档上传' : name === 'mic' ? '语音输入' : '图片上传'
    notify(`${label}即将支持`)
  }

  /** 从任务视图返回对话 */
  function onBackFromTask(): void {
    clearTask()
  }

  /** 切换会话 */
  async function onSwitch(id: string): Promise<void> {
    await switchThread(id)
    showHistory.value = false
    nextTick(scrollToBottom)
  }

  /** 删除会话（二次确认） */
  async function onRemove(id: string): Promise<void> {
    if (window.confirm('确定删除该会话？该操作不可撤销。')) {
      await removeThread(id)
    }
  }
</script>

<style scoped>
  .agent-sidebar {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--ag-card-bg);
  }

  .message-area {
    flex: 1;
    min-height: 0;
    /* 水平内边距收窄，气泡更贴近侧栏边框 */
    padding: 14px 6px;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .chat-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    text-align: center;
  }

  .chat-empty-logo {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    margin-bottom: 12px;
    font-size: 18px;
    font-weight: 700;
    color: #fff;
    background: var(--ag-primary);
    border-radius: 12px;
  }

  .chat-empty-desc {
    margin: 0 0 6px;
    font-size: 13px;
    color: var(--ag-text-secondary);
  }

  .chat-empty-tip {
    margin: 0;
    font-size: 12px;
    color: var(--ag-text-placeholder);
  }

  .chat-error,
  .chat-toast {
    flex-shrink: 0;
    padding: 8px 12px;
    margin: 0 12px 8px;
    font-size: 12px;
    border-radius: var(--ag-radius-input);
  }

  .chat-error {
    color: var(--ag-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
  }

  .chat-toast {
    color: var(--ag-primary);
    background: var(--ag-primary-light);
  }

  .tool-confirm {
    flex-shrink: 0;
    padding: 12px;
    margin: 0 12px 8px;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: var(--ag-radius-input);
  }

  .tc-text {
    margin: 0 0 10px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--ag-text-primary);
  }

  .tc-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  .tc-cancel,
  .tc-ok {
    height: 30px;
    padding: 0 14px;
    font-size: 12px;
    cursor: pointer;
    border-radius: var(--ag-radius-input);
  }

  .tc-cancel {
    color: var(--ag-text-secondary);
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border);
  }

  .tc-ok {
    color: #fff;
    background: var(--ag-danger);
    border: none;
  }

  .mode-hint {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 6px 12px;
    margin: 0 12px;
    font-size: 12px;
    color: var(--ag-primary);
    background: var(--ag-primary-light);
    border-radius: var(--ag-radius-input);
  }

  .mode-hint button {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--ag-primary);
    cursor: pointer;
    background: none;
    border: none;
  }

  /* 历史会话浮层 */
  .history-pop {
    position: absolute;
    top: 8px;
    right: 10px;
    left: 10px;
    z-index: 30;
    max-height: 320px;
    overflow-y: auto;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
    box-shadow: var(--ag-shadow-pop);
  }

  .history-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    font-size: 13px;
    font-weight: 600;
    color: var(--ag-text-primary);
    border-bottom: 1px solid var(--ag-border);
  }

  .history-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .history-empty {
    padding: 16px;
    font-size: 12px;
    color: var(--ag-text-secondary);
    text-align: center;
  }

  .history-list {
    padding: 6px;
    margin: 0;
    list-style: none;
  }

  .history-item {
    display: flex;
    align-items: center;
    border-radius: 6px;
  }

  .history-item:hover,
  .history-item.active {
    background: var(--ag-primary-light);
  }

  .history-title {
    flex: 1;
    padding: 8px 10px;
    overflow: hidden;
    font-size: 13px;
    color: var(--ag-text-primary);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    background: none;
    border: none;
  }

  .history-del {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    margin-right: 4px;
    color: var(--ag-text-placeholder);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .history-del:hover {
    color: var(--ag-danger);
  }
</style>
