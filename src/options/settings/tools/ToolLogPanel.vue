<!--
  运行日志弹层（工具维度，从 IndexedDB 读取，已脱敏）
  外层套 ToolModal，内部为运行记录时间线。切换工具时按 tool.id 重新加载。
-->
<template>
  <ToolModal :title="`日志与审计 · ${tool.name}`" @close="emit('close')">
    <div class="tabs">
      <button type="button" class="tab" :class="{ active: tab === 'run' }" @click="tab = 'run'">运行日志</button>
      <button type="button" class="tab" :class="{ active: tab === 'audit' }" @click="tab = 'audit'">变更审计</button>
    </div>

    <div v-if="tab === 'run'" class="logs">
      <div v-if="loading" class="muted">加载日志…</div>
      <div v-else-if="!logs.length" class="muted">暂无运行日志</div>
      <ul v-else class="log-list">
        <li v-for="l in logs" :key="l.id" class="log-item">
          <span class="log-dot" :style="{ background: statusColor(l.status) }"></span>
          <div class="log-body">
            <div class="log-head">
              <span class="log-status">{{ statusLabel(l.status) }}</span>
              <span class="log-time">{{ formatDateTime(l.ranAt) }}</span>
            </div>
            <div class="log-meta">{{ l.source }} · {{ l.durationMs }}ms</div>
            <div class="log-io"><span class="io-k">输入</span>{{ l.inputSummary }}</div>
            <div class="log-io"><span class="io-k">结果</span>{{ l.result }}</div>
          </div>
        </li>
      </ul>
    </div>

    <div v-else class="logs">
      <div v-if="loading" class="muted">加载审计…</div>
      <div v-else-if="!changeLogs.length" class="muted">暂无变更记录</div>
      <ul v-else class="log-list">
        <li v-for="c in changeLogs" :key="c.id" class="log-item">
          <span class="log-dot" :style="{ background: '#246bfd' }"></span>
          <div class="log-body">
            <div class="log-head">
              <span class="log-status">{{ changeTypeLabel(c.type) }}</span>
              <span class="log-time">{{ formatDateTime(c.createdAt) }}</span>
            </div>
            <div class="log-meta">{{ c.source }} · {{ c.operator }}</div>
            <div class="log-io"><span class="io-k">说明</span>{{ c.summary }}</div>
          </div>
        </li>
      </ul>
    </div>
  </ToolModal>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import type { ToolConfig, ToolRunLog, ToolChangeLog, ChangeLogType } from '../../../core/types'
  import { getLogs, getChangeLogs } from '../../../core/tools/toolAdmin'
  import { formatDateTime } from '../../../core/util/time'
  import ToolModal from './ToolModal.vue'

  const props = defineProps<{ tool: ToolConfig }>()
  const emit = defineEmits<{ close: [] }>()

  const tab = ref<'run' | 'audit'>('run')
  const logs = ref<ToolRunLog[]>([])
  const changeLogs = ref<ToolChangeLog[]>([])
  const loading = ref(false)

  /** 变更类型 → 中文 */
  const CHANGE_TYPE_LABEL: Record<ChangeLogType, string> = {
    create: '新建',
    edit: '编辑',
    toggle: '启停',
    permission: '权限变更',
    risk: '风险调整',
    delete: '删除',
    restore: '恢复',
    policy: '策略变更'
  }

  function changeTypeLabel(t: ChangeLogType): string {
    return CHANGE_TYPE_LABEL[t] ?? t
  }

  /** 状态 → 颜色（点） */
  const STATUS_COLOR: Record<ToolRunLog['status'], string> = {
    success: '#22c55e',
    failed: '#dc2626',
    rejected: '#ea580c',
    timeout: '#dc2626',
    awaiting: '#6b7280',
    canceled: '#6b7280'
  }

  /** 状态 → 中文 */
  const STATUS_LABEL: Record<ToolRunLog['status'], string> = {
    success: '成功',
    failed: '失败',
    rejected: '已拒绝',
    awaiting: '待处理',
    canceled: '已取消',
    timeout: '超时'
  }

  function statusColor(s: ToolRunLog['status']): string {
    return STATUS_COLOR[s] ?? '#6b7280'
  }

  function statusLabel(s: ToolRunLog['status']): string {
    return STATUS_LABEL[s] ?? s
  }

  /** 切换工具时重新加载其运行日志（已脱敏）与变更审计 */
  watch(
    () => props.tool.id,
    async (id) => {
      loading.value = true
      try {
        const [runs, changes] = await Promise.all([getLogs(id), getChangeLogs(id)])
        logs.value = runs
        changeLogs.value = changes
      } finally {
        loading.value = false
      }
    },
    { immediate: true }
  )
</script>

<style scoped>
  .tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--set-border);
  }

  .tab {
    padding: 8px 14px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .tab.active {
    font-weight: 600;
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .log-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .log-item {
    display: flex;
    gap: 10px;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .log-dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
  }

  .log-body {
    flex: 1;
    min-width: 0;
  }

  .log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .log-status {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .log-time {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .log-meta {
    margin: 2px 0 6px;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .log-io {
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-primary);
    word-break: break-word;
  }

  .io-k {
    display: inline-block;
    width: 34px;
    color: var(--set-text-secondary);
  }

  .muted {
    padding: 24px 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }
</style>
