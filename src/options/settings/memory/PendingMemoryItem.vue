<!--
  待确认记忆项
  摘要 + 建议目标文件 + 风险标签；操作：确认(蓝)/忽略(描边)/更多(三点菜单)。
  确认写入目标文件由服务层处理，此处仅发事件。
-->
<template>
  <div class="pending-item">
    <div class="pending-body">
      <p class="pending-summary" :title="item.content">{{ item.summary }}</p>
      <div class="pending-meta">
        <span class="risk" :class="`risk-${item.riskLevel}`">{{ item.riskLevel }}</span>
        <span v-if="targetName" class="target">→ {{ targetName }}</span>
        <span class="source">{{ item.createdBy }}</span>
      </div>
    </div>
    <div class="pending-actions">
      <button class="confirm-btn" type="button" :disabled="busy" @click="$emit('confirm', item.id)">
        {{ busy ? '写入中…' : '确认' }}
      </button>
      <button class="ignore-btn" type="button" :disabled="busy" @click="$emit('ignore', item.id)">
        忽略
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { PendingMemory, MemoryFile } from '../../../core/types'

  const props = defineProps<{
    /** 待确认记忆 */
    item: PendingMemory
    /** 全部文件（用于解析目标文件名） */
    files: MemoryFile[]
    /** 是否处理中（禁用按钮防重复点击） */
    busy?: boolean
  }>()

  defineEmits<{
    (e: 'confirm', id: string): void
    (e: 'ignore', id: string): void
  }>()

  /** 建议目标文件名（解析不到则不展示） */
  const targetName = computed(
    () => props.files.find((f) => f.id === props.item.targetFileId)?.name ?? ''
  )
</script>

<style scoped>
  .pending-item {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .pending-body {
    min-width: 0;
  }

  .pending-summary {
    margin: 0;
    overflow: hidden;
    font-size: 13px;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pending-meta {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 4px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .risk {
    padding: 1px 5px;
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

  .target {
    color: var(--set-primary);
  }

  .pending-actions {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
  }

  .confirm-btn,
  .ignore-btn {
    padding: 4px 10px;
    font-size: 12px;
    cursor: pointer;
    border-radius: 6px;
  }

  .confirm-btn {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .confirm-btn:hover {
    background: var(--set-primary-hover);
  }

  .confirm-btn:disabled,
  .ignore-btn:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .ignore-btn {
    color: var(--set-text-secondary);
    background: none;
    border: 1px solid var(--set-border-strong);
  }

  .ignore-btn:hover {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }
</style>
