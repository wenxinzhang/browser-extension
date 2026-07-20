<!--
  模型建议抽屉
  懒加载：打开后点「生成建议」才调当前模型（无模型给明确错误态）。
  每条建议默认不写入，须点「接受」才落库（建新版本）；可忽略。teleport 到 body。
-->
<template>
  <teleport to="body">
    <div
      ref="maskRef"
      class="drawer-mask"
      tabindex="-1"
      @click.self="$emit('close')"
      @keydown.esc="onClose"
    >
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="模型建议">
        <div class="drawer-head">
          <h3 class="drawer-title">模型建议</h3>
          <button class="close-x" type="button" aria-label="关闭" @click="onClose">
            <CloseIcon :size="18" />
          </button>
        </div>

        <p class="drawer-desc">
          调用当前模型分析该记忆文件并给出改写建议。建议默认不写入，需逐条确认后才落库。
        </p>

        <button v-if="!started" class="gen-btn" type="button" @click="generate">
          <SparkIcon :size="15" />
          <span>生成建议</span>
        </button>

        <p v-if="loading" class="hint">正在生成建议…</p>
        <p v-if="localError" class="err" role="alert">{{ localError }}</p>
        <p v-if="started && !loading && !localError && suggestions.length === 0" class="hint">
          模型未给出建议（内容可能已较完善）。
        </p>

        <ul v-if="suggestions.length" class="sug-list">
          <li v-for="s in suggestions" :key="s.id" class="sug-item">
            <div class="sug-top">
              <span class="sug-type" :class="`ty-${s.type}`">{{ typeLabel(s.type) }}</span>
              <span class="sug-risk" :class="`risk-${s.riskLevel}`">{{ s.riskLevel }}</span>
            </div>
            <p class="sug-summary">{{ s.summary }}</p>
            <div v-if="s.originalSnippet" class="sug-block">
              <span class="blk-label">原文</span>
              <pre class="blk-text">{{ s.originalSnippet }}</pre>
            </div>
            <div class="sug-block">
              <span class="blk-label">建议</span>
              <pre class="blk-text">{{ s.suggestedContent }}</pre>
            </div>
            <div class="sug-actions">
              <button class="accept-btn" type="button" :disabled="acceptingId === s.id" @click="onAccept(s)">
                {{ acceptingId === s.id ? '写入中…' : '接受' }}
              </button>
              <button class="ignore-btn" type="button" @click="onIgnore(s.id)">忽略</button>
            </div>
          </li>
        </ul>
      </aside>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, onMounted, onBeforeUnmount } from 'vue'
  import type { MemorySuggestion, MemorySuggestionType } from '../../../core/types'
  import { useMemoryCenter } from './useMemoryCenter'
  import { CloseIcon, SparkIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 目标文件 ID */
    fileId: string
  }>()

  const emit = defineEmits<{
    (e: 'close'): void
  }>()

  const { getModelSuggestions, acceptSuggestion, error: composableError } = useMemoryCenter()

  /** 遮罩元素引用（打开后聚焦，使 Esc 立即可用） */
  const maskRef = ref<HTMLElement | null>(null)
  /** 是否已发起过生成 */
  const started = ref(false)
  /** 生成中 */
  const loading = ref(false)
  /** 就地错误（如未配置模型） */
  const localError = ref<string | null>(null)
  /** 建议列表 */
  const suggestions = ref<MemorySuggestion[]>([])
  /** 正在接受的建议 ID */
  const acceptingId = ref<string | null>(null)
  /** 中断控制器（关闭抽屉时取消进行中的模型请求） */
  let controller: AbortController | null = null

  /** 建议类型中文标签 */
  function typeLabel(t: MemorySuggestionType): string {
    return { add: '新增', update: '更新', remove: '删除', 'resolve-conflict': '修正冲突' }[t] ?? t
  }

  /** 生成建议（懒加载，点按钮才调模型） */
  async function generate(): Promise<void> {
    started.value = true
    loading.value = true
    localError.value = null
    controller = new AbortController()
    try {
      suggestions.value = await getModelSuggestions(props.fileId, controller.signal)
    } catch (e) {
      localError.value = (e as Error)?.message ?? '生成建议失败'
    } finally {
      loading.value = false
      controller = null
    }
  }

  /** 接受一条建议（写入文件，建新版本）：仅成功才从列表移除，失败就地提示 */
  async function onAccept(s: MemorySuggestion): Promise<void> {
    acceptingId.value = s.id
    localError.value = null
    const ok = await acceptSuggestion(props.fileId, s)
    acceptingId.value = null
    if (ok) {
      suggestions.value = suggestions.value.filter((x) => x.id !== s.id)
    } else {
      localError.value = composableError.value ?? '接受建议失败，请重试。'
    }
  }

  /** 忽略一条建议（仅从当前列表移除，不落库） */
  function onIgnore(id: string): void {
    suggestions.value = suggestions.value.filter((x) => x.id !== id)
  }

  /** 关闭（中断进行中的请求） */
  function onClose(): void {
    controller?.abort()
    emit('close')
  }

  onMounted(() => maskRef.value?.focus())
  onBeforeUnmount(() => controller?.abort())
</script>

<style scoped>
  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    justify-content: flex-end;
    background: rgb(0 0 0 / 40%);
  }

  .drawer-mask:focus {
    outline: none;
  }

  .drawer {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 440px;
    max-width: 92vw;
    height: 100%;
    padding: 24px;
    overflow-y: auto;
    background: var(--set-card-bg);
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .drawer-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .close-x {
    display: inline-flex;
    padding: 4px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .drawer-desc {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-secondary);
  }

  .gen-btn {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    align-self: flex-start;
    padding: 8px 16px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .hint {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .err {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }

  .sug-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .sug-item {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .sug-top {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .sug-type {
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 4px;
  }

  .sug-type.ty-remove {
    color: var(--set-danger);
    background: #fdeeee;
  }

  .sug-risk {
    padding: 1px 6px;
    font-size: 11px;
    font-weight: 600;
    border-radius: 4px;
  }

  .risk-L0,
  .risk-L1 {
    color: var(--set-success);
    background: #e9faf0;
  }

  .risk-L2 {
    color: #f59e0b;
    background: #fef4e6;
  }

  .risk-L3,
  .risk-L4,
  .risk-L5 {
    color: var(--set-danger);
    background: #fdeeee;
  }

  .sug-summary {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .sug-block {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .blk-label {
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .blk-text {
    max-height: 120px;
    padding: 8px 10px;
    margin: 0;
    overflow: auto;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 12px;
    color: var(--set-text-primary);
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 6px;
  }

  .sug-actions {
    display: flex;
    gap: 8px;
  }

  .accept-btn {
    padding: 5px 14px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 7px;
  }

  .accept-btn:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .ignore-btn {
    padding: 5px 12px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .ignore-btn:hover {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }
</style>
