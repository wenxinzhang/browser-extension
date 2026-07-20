<!--
  记忆文件列表项
  文件图标 + 名称 + 说明 + 启用/停用标签 + 更新时间；选中态高亮。整行可点选。
-->
<template>
  <button
    class="file-item"
    :class="{ active }"
    type="button"
    :aria-pressed="active"
    @click="$emit('select', file.id)"
  >
    <span class="file-icon" :class="`type-${file.type}`">
      <FileIcon :size="18" />
    </span>
    <span class="file-main">
      <span class="file-top">
        <span class="file-name" :title="file.name">{{ file.name }}</span>
        <span class="file-status" :class="file.enabled ? 'on' : 'off'">
          {{ file.enabled ? '启用' : '停用' }}
        </span>
      </span>
      <span class="file-desc" :title="file.description">{{ file.description || '—' }}</span>
      <span class="file-meta">
        <span class="file-ver">{{ file.currentVersion }}</span>
        <span class="file-time">{{ formatRelative(file.updatedAt) }}</span>
      </span>
    </span>
  </button>
</template>

<script setup lang="ts">
  import type { MemoryFile } from '../../../core/types'
  import { formatRelative } from '../../../core/util/time'
  import { FileIcon } from '../../../sidepanel/ui/icons'

  defineProps<{
    /** 文件数据 */
    file: MemoryFile
    /** 是否选中 */
    active: boolean
  }>()

  defineEmits<{
    /** 选中该文件 */
    (e: 'select', id: string): void
  }>()
</script>

<style scoped>
  .file-item {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    width: 100%;
    padding: 10px 12px;
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 10px;
  }

  .file-item:hover {
    background: var(--set-hover-bg);
  }

  .file-item.active {
    background: var(--set-primary-light);
    border-color: var(--set-primary);
  }

  .file-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 8px;
  }

  /* 不同类型给不同底色，视觉区分 */
  .file-icon.type-soul {
    color: #8b5cf6;
    background: #f2ecfe;
  }

  .file-icon.type-user {
    color: #0ea5e9;
    background: #e6f6fe;
  }

  .file-icon.type-tool {
    color: #f59e0b;
    background: #fef4e6;
  }

  .file-main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .file-top {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .file-name {
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-status {
    flex-shrink: 0;
    padding: 1px 6px;
    font-size: 11px;
    border-radius: 4px;
  }

  .file-status.on {
    color: var(--set-success);
    background: #e9faf0;
  }

  .file-status.off {
    color: var(--set-text-placeholder);
    background: var(--set-hover-bg);
  }

  .file-desc {
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-meta {
    display: flex;
    gap: 8px;
    margin-top: 2px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }
</style>
