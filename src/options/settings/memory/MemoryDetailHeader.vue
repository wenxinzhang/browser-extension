<!--
  记忆详情头部
  左：文件图标 + 名称 + 说明 + 启用开关；右：版本选择 + 历史版本 + 模型建议 + 编辑。
  各操作以事件冒泡给详情面板处理（打开弹层/进入编辑态）。
-->
<template>
  <header class="detail-head">
    <div class="head-left">
      <span class="head-icon"><FileIcon :size="20" /></span>
      <div class="head-text">
        <div class="head-title-row">
          <h2 class="head-name" :title="file.name">{{ file.name }}</h2>
          <span class="risk-tag" :class="`risk-${file.riskLevel}`">{{ file.riskLevel }}</span>
        </div>
        <p class="head-desc">{{ file.description || '—' }}</p>
      </div>
    </div>

    <div class="head-actions">
      <label class="enable-switch" :title="file.builtin ? '内置文件不可停用' : '启用/停用'">
        <input
          type="checkbox"
          :checked="file.enabled"
          :disabled="file.builtin"
          @change="onToggle"
        />
        <span>{{ file.enabled ? '已启用' : '已停用' }}</span>
      </label>

      <button class="icon-btn" type="button" title="历史版本" @click="$emit('versions')">
        <HistoryIcon :size="16" />
      </button>
      <button class="icon-btn" type="button" title="模型建议" @click="$emit('suggest')">
        <SparkIcon :size="16" />
      </button>
      <button class="edit-btn" :class="{ done: editing }" type="button" @click="$emit('edit')">
        <component :is="editing ? CheckIcon : EditIcon" :size="15" />
        <span>{{ editing ? '完成' : '编辑' }}</span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
  import type { MemoryFile } from '../../../core/types'
  import { FileIcon, HistoryIcon, SparkIcon, EditIcon, CheckIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 当前文件 */
    file: MemoryFile
    /** 是否处于编辑态（决定按钮显示「编辑」还是「完成」） */
    editing: boolean
  }>()

  const emit = defineEmits<{
    (e: 'versions'): void
    (e: 'suggest'): void
    (e: 'edit'): void
    (e: 'toggle', enabled: boolean): void
  }>()

  /** 切换启用态（内置文件被禁用，不会触发） */
  function onToggle(evt: Event): void {
    if (props.file.builtin) return
    emit('toggle', (evt.target as HTMLInputElement).checked)
  }
</script>

<style scoped>
  .detail-head {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--set-border);
  }

  .head-left {
    display: flex;
    gap: 12px;
    min-width: 0;
  }

  .head-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 10px;
  }

  .head-title-row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .head-name {
    margin: 0;
    overflow: hidden;
    font-size: 17px;
    font-weight: 700;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .risk-tag {
    flex-shrink: 0;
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

  .head-desc {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .head-actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  .enable-switch {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    margin-right: 4px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
  }

  .enable-switch input:disabled {
    cursor: not-allowed;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .icon-btn:hover {
    color: var(--set-primary);
    border-color: var(--set-primary);
  }

  .edit-btn {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    padding: 7px 14px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .edit-btn:hover {
    background: var(--set-primary-hover);
  }

  /* 编辑态：按钮转为「完成」，用成功色区分 */
  .edit-btn.done {
    background: var(--set-success);
  }

  .edit-btn.done:hover {
    background: var(--set-success);
    opacity: 0.9;
  }
</style>
