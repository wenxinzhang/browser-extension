<!--
  单条消息气泡
  用户消息右对齐纯文本；智能体消息左对齐 Markdown 渲染 + 操作条（复制/重新生成），不带头像。
-->
<template>
  <!-- 工具结果消息：独立的工具调用展示块 -->
  <ToolCallBlock v-if="message.role === 'tool'" :message="message" />

  <!-- 空内容的 assistant 占位（纯工具调用步）不渲染气泡 -->
  <div v-else-if="!isEmptyAssistant" class="msg" :class="`msg-${message.role}`">
    <div class="msg-main">
      <!-- 路由徽标：知识库/联网车道的回复标注来源（chat 不展示） -->
      <span v-if="routeBadge" class="msg-route-badge">{{ routeBadge }}</span>
      <!-- 智能体：Markdown 渲染 -->
      <div
        v-if="message.role === 'assistant'"
        class="msg-body markdown"
        v-html="rendered"
      ></div>
      <!-- 用户：纯文本，保留换行 -->
      <div v-else class="msg-body msg-user-text">{{ message.content }}</div>

      <!-- 操作条：仅智能体且非生成中——复制 / 重新生成 / 赞 / 踩 -->
      <div v-if="message.role === 'assistant' && showActions" class="msg-actions">
        <button class="msg-act" :class="{ ok: copied }" type="button" aria-label="复制" :title="copied ? '已复制' : '复制'" @click="onCopy">
          <CopyIcon :size="15" />
          <span>{{ copied ? '已复制' : '复制' }}</span>
        </button>
        <button v-if="canRegenerate" class="msg-act" type="button" aria-label="重新生成" title="重新生成" @click="emit('regenerate')">
          <RegenIcon :size="15" />
          <span>重新生成</span>
        </button>
        <button class="msg-act" :class="{ on: feedback === 'like' }" type="button" aria-label="赞" title="赞" :aria-pressed="feedback === 'like'" @click="onFeedback('like')">
          <LikeIcon :size="15" />
          <span>赞</span>
        </button>
        <button class="msg-act" :class="{ on: feedback === 'dislike' }" type="button" aria-label="踩" title="踩" :aria-pressed="feedback === 'dislike'" @click="onFeedback('dislike')">
          <DislikeIcon :size="15" />
          <span>踩</span>
        </button>
      </div>

      <!-- AI 建议动作 chips：仅智能体且有建议时，点击即作为新输入发送 -->
      <div
        v-if="message.role === 'assistant' && showActions && message.suggestions?.length"
        class="msg-chips"
        role="group"
        aria-label="建议回复"
      >
        <button
          v-for="(s, i) in message.suggestions"
          :key="i"
          class="msg-chip"
          type="button"
          :disabled="generating"
          @click="emit('suggest', s)"
        >
          {{ s }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import type { Message } from '../../core/types'
  import { ROUTE_LABELS } from '../../core/router/types'
  import { renderMarkdown } from '../../core/util/markdown'
  import ToolCallBlock from './ToolCallBlock.vue'
  import { CopyIcon, RegenIcon, LikeIcon, DislikeIcon } from './icons'

  const props = defineProps<{
    message: Message
    /** 是否为最后一条消息（决定能否重新生成） */
    canRegenerate?: boolean
    /** 是否展示操作条（生成中隐藏） */
    showActions?: boolean
    /** 是否正在生成（生成中禁用建议 chip，避免点击静默失效） */
    generating?: boolean
  }>()

  const emit = defineEmits<{ regenerate: []; suggest: [text: string] }>()

  const copied = ref(false)
  /** 赞/踩本地状态（互斥）；暂无后端反馈接口，仅本地 UI 状态 */
  const feedback = ref<'like' | 'dislike' | null>(null)

  /**
   * 切换赞/踩：再次点击同一项取消，赞与踩互斥
   * @param kind 反馈类型
   */
  function onFeedback(kind: 'like' | 'dislike'): void {
    feedback.value = feedback.value === kind ? null : kind
  }

  /** 空内容的 assistant 消息（纯工具调用步的占位），不渲染气泡 */
  const isEmptyAssistant = computed(
    () => props.message.role === 'assistant' && !props.message.content.trim()
  )

  /** 渲染后的 HTML（仅智能体消息用） */
  const rendered = computed(() => renderMarkdown(props.message.content || ''))

  /** 路由徽标文案：仅智能体回复的 knowledge/web 车道展示（user 消息虽也盖 route，但不展示） */
  const routeBadge = computed(() => {
    if (props.message.role !== 'assistant') return ''
    const r = props.message.route
    return r === 'knowledge' || r === 'web' ? ROUTE_LABELS[r] : ''
  })

  /** 复制原始文本到剪贴板 */
  async function onCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(props.message.content)
      copied.value = true
      setTimeout(() => (copied.value = false), 1500)
    } catch {
      // 剪贴板不可用时静默（罕见），不打断使用
    }
  }
</script>

<style scoped>
  .msg {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
  }

  .msg-user {
    flex-direction: row-reverse;
  }

  .msg-main {
    min-width: 0;
    max-width: 86%;
  }

  /* 智能体消息占满可用宽度，内容更贴近边框 */
  .msg-assistant .msg-main {
    flex: 1;
    max-width: none;
  }

  /* 路由徽标：标注该回复来自知识库/联网车道 */
  .msg-route-badge {
    display: inline-block;
    margin-bottom: 4px;
    padding: 1px 8px;
    font-size: 11px;
    color: var(--ag-primary);
    background: var(--ag-primary-light);
    border-radius: 999px;
  }

  .msg-body {
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.6;
    border-radius: var(--ag-radius-card);
  }

  .msg-assistant .msg-body {
    color: var(--ag-text-primary);
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border);
    border-top-left-radius: 4px;
    box-shadow: var(--ag-shadow-card);
  }

  .msg-user-text {
    color: #fff;
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--ag-primary);
    border-top-right-radius: 4px;
  }

  .msg-actions {
    display: flex;
    gap: 2px;
    margin-top: 8px;
  }

  .msg-act {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 4px 8px;
    font-size: 12px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
    transition:
      color 0.15s,
      background 0.15s;
  }

  .msg-act:hover {
    color: var(--ag-primary);
    background: var(--ag-primary-light);
  }

  .msg-act.on,
  .msg-act.ok {
    color: var(--ag-primary);
  }

  .msg-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }

  .msg-chip {
    padding: 5px 12px;
    font-size: 12px;
    line-height: 1.3;
    color: var(--ag-primary);
    text-align: left;
    cursor: pointer;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: 999px;
    transition:
      background 0.15s,
      border-color 0.15s;
  }

  .msg-chip:hover:not(:disabled) {
    background: var(--ag-primary-light);
    border-color: var(--ag-primary);
  }

  .msg-chip:disabled {
    opacity: 0.5;
    cursor: default;
  }

  /* Markdown 内容排版（deep 穿透到 v-html 生成的节点） */
  .markdown :deep(p) {
    margin: 0 0 8px;
  }

  .markdown :deep(p:last-child) {
    margin-bottom: 0;
  }

  .markdown :deep(pre) {
    padding: 10px;
    margin: 8px 0;
    overflow-x: auto;
    font-size: 12px;
    background: #f6f8fa;
    border-radius: var(--ag-radius-input);
  }

  .markdown :deep(code) {
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 12px;
  }

  .markdown :deep(:not(pre) > code) {
    padding: 1px 5px;
    background: var(--ag-page-bg);
    border-radius: 4px;
  }

  .markdown :deep(ul),
  .markdown :deep(ol) {
    padding-left: 20px;
    margin: 8px 0;
  }

  .markdown :deep(a) {
    color: var(--ag-primary);
  }

  /* 表格：窄屏可横向滚动，不撑破侧栏 */
  .markdown :deep(table) {
    display: block;
    width: 100%;
    margin: 8px 0;
    overflow-x: auto;
    font-size: 12px;
    border-collapse: collapse;
  }

  .markdown :deep(th),
  .markdown :deep(td) {
    padding: 5px 9px;
    text-align: left;
    white-space: nowrap;
    border: 1px solid var(--ag-border-strong);
  }

  .markdown :deep(th) {
    font-weight: 600;
    background: var(--ag-page-bg);
  }

  .markdown :deep(tr:nth-child(2n) td) {
    background: var(--ag-page-bg);
  }

  .markdown :deep(blockquote) {
    padding: 2px 12px;
    margin: 8px 0;
    color: var(--ag-text-secondary);
    border-left: 3px solid var(--ag-border-strong);
  }

  .markdown :deep(h1),
  .markdown :deep(h2),
  .markdown :deep(h3) {
    margin: 10px 0 6px;
    font-size: 14px;
    font-weight: 600;
  }

  .markdown :deep(img) {
    max-width: 100%;
    height: auto;
    border-radius: var(--ag-radius-input);
  }
</style>
