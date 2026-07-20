<!--
  记忆详情底部
  展示创建人/创建时间/最后更新/更新人；右侧「复制内容」按钮。
-->
<template>
  <footer class="detail-foot">
    <div class="meta">
      <span>创建人：{{ file.createdBy || '—' }}</span>
      <span>创建于：{{ formatDateTime(file.createdAt) }}</span>
      <span>最后更新：{{ formatDateTime(file.updatedAt) }}</span>
      <span>更新人：{{ file.updatedBy || '—' }}</span>
    </div>
    <button class="copy-btn" type="button" @click="onCopy">
      <CopyIcon :size="14" />
      <span>{{ copied ? '已复制' : '复制内容' }}</span>
    </button>
  </footer>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import type { MemoryFile } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { CopyIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 当前文件 */
    file: MemoryFile
  }>()

  /** 复制成功的瞬时反馈 */
  const copied = ref(false)

  /** 复制文件内容到剪贴板（失败静默，不阻断） */
  async function onCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(props.file.content)
      copied.value = true
      setTimeout(() => (copied.value = false), 1500)
    } catch {
      // 剪贴板不可用时静默
    }
  }
</script>

<style scoped>
  .detail-foot {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
    padding-top: 12px;
    margin-top: 4px;
    border-top: 1px solid var(--set-border);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .copy-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 5px;
    align-items: center;
    padding: 6px 12px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .copy-btn:hover {
    color: var(--set-primary);
    border-color: var(--set-primary);
  }
</style>
