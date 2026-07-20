<!--
  运行日志表格行
  时间 / 智能体 / 类型 / 内容摘要 / 状态 / 耗时 / 操作（查看详情）。
-->
<template>
  <tr class="log-row" @click="$emit('detail', log.id)">
    <td class="col-time">{{ formatDateTime(log.startedAt) }}</td>
    <td class="col-agent">
      <span class="agent-badge">
        <SparkIcon :size="12" />
      </span>
      <span class="agent-name">{{ log.agentName || '智能体' }}</span>
    </td>
    <td class="col-type"><LogTypeTag :category="log.category" /></td>
    <td class="col-summary" :title="log.summary">{{ log.summary }}</td>
    <td class="col-status"><LogStatusTag :status="log.status" /></td>
    <td class="col-duration">{{ formatDuration(log.duration) }}</td>
    <td class="col-action">
      <button class="detail-link" type="button" @click.stop="$emit('detail', log.id)">查看详情</button>
    </td>
  </tr>
</template>

<script setup lang="ts">
  import type { RunLog } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { formatDuration } from './logMeta'
  import LogTypeTag from './LogTypeTag.vue'
  import LogStatusTag from './LogStatusTag.vue'
  import { SparkIcon } from '../../../sidepanel/ui/icons'

  defineProps<{ log: RunLog }>()
  defineEmits<{ (e: 'detail', id: string): void }>()
</script>

<style scoped>
  .log-row {
    cursor: pointer;
    border-top: 1px solid var(--set-border);
  }

  .log-row:hover {
    background: var(--set-hover-bg);
  }

  td {
    padding: 12px 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    vertical-align: middle;
  }

  .col-time {
    font-variant-numeric: tabular-nums;
    color: var(--set-text-secondary);
    white-space: nowrap;
  }

  .col-agent {
    white-space: nowrap;
  }

  .agent-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    margin-right: 6px;
    color: var(--set-primary);
    vertical-align: middle;
    background: var(--set-primary-light);
    border-radius: 5px;
  }

  .agent-name {
    vertical-align: middle;
  }

  .col-summary {
    max-width: 340px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 与表头同步：窄内容宽度隐藏内容摘要单元格（断点对齐 LogTable 的 1040） */
  @container run-log-page (max-width: 1040px) {
    .col-summary {
      display: none;
    }
  }

  .col-duration {
    font-variant-numeric: tabular-nums;
    color: var(--set-text-secondary);
    white-space: nowrap;
  }

  .detail-link {
    padding: 0;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .detail-link:hover {
    text-decoration: underline;
  }
</style>
