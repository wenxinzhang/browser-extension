<!--
  工具调用展示块（P4）
  渲染一条 tool 消息：状态徽标 + 富卡片（如"已打开页面"）+ 可折叠的原始结果文本。
-->
<template>
  <div class="tool-block" :class="{ error: message.isError }">
    <button class="tool-summary" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
      <span class="tool-chevron" :class="{ open: expanded }">›</span>
      <span class="tool-label">
        <span class="tool-kind">🔧 {{ message.toolName || '工具' }}</span>
        <span class="tool-status">{{ statusText }}</span>
      </span>
    </button>

    <!-- 富卡片：结构化结果（标题/URL/状态） -->
    <a
      v-if="message.card && message.card.url"
      class="tool-card"
      :href="message.card.url"
      target="_blank"
      rel="noopener noreferrer"
    >
      <span class="card-title">{{ message.card.title }}</span>
      <span v-if="message.card.subtitle" class="card-sub">{{ message.card.subtitle }}</span>
      <span class="card-url">{{ message.card.url }}</span>
      <span v-if="message.card.status" class="card-badge">✓ {{ message.card.status }}</span>
    </a>

    <!-- 可折叠原始结果文本 -->
    <pre v-if="expanded" class="tool-raw">{{ message.content }}</pre>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { Message } from '../../core/types'

  const props = defineProps<{ message: Message }>()

  /** 是否展开原始结果 */
  const expanded = ref(false)

  /** 状态文案：错误/卡片状态/默认完成 */
  const statusText = computed(() => {
    if (props.message.isError) return '执行失败'
    return props.message.card?.status || '已完成'
  })
</script>

<style scoped>
  .tool-block {
    margin-bottom: 12px;
    overflow: hidden;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border);
    border-radius: var(--ag-radius-card);
  }

  .tool-block.error {
    border-color: #fecaca;
  }

  .tool-summary {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
    padding: 8px 10px;
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
  }

  .tool-chevron {
    font-size: 15px;
    color: var(--ag-text-placeholder);
    transition: transform 0.15s;
  }

  .tool-chevron.open {
    transform: rotate(90deg);
  }

  .tool-label {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }

  .tool-kind {
    font-size: 12px;
    font-weight: 600;
    color: var(--ag-text-primary);
  }

  .tool-status {
    font-size: 11px;
    color: var(--ag-text-secondary);
  }

  .tool-block.error .tool-status {
    color: var(--ag-danger);
  }

  .tool-card {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px;
    margin: 0 10px 10px;
    text-decoration: none;
    background: var(--ag-page-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-input);
  }

  .card-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--ag-text-primary);
  }

  .card-sub {
    font-size: 12px;
    color: var(--ag-text-secondary);
  }

  .card-url {
    overflow: hidden;
    font-size: 11px;
    color: var(--ag-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-badge {
    margin-top: 2px;
    font-size: 11px;
    color: var(--ag-success, #16a34a);
  }

  .tool-raw {
    max-height: 200px;
    padding: 10px;
    margin: 0 10px 10px;
    overflow: auto;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 11px;
    line-height: 1.5;
    color: var(--ag-text-secondary);
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--ag-page-bg);
    border-radius: var(--ag-radius-input);
  }
</style>
