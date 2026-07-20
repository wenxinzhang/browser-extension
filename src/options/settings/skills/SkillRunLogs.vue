<!--
  详情页签 5：运行日志（技能维度，从 IndexedDB 读取，已脱敏）
  注：全局「运行日志」页落地后再打通；此处仅展示本技能的运行记录。
-->
<template>
  <div class="logs">
    <div v-if="loading" class="muted">加载日志…</div>
    <div v-else-if="!logs.length" class="muted">该技能暂无运行记录。</div>
    <ul v-else class="log-list">
      <li v-for="l in logs" :key="l.id" class="log-item">
        <span class="log-dot" :style="{ background: statusColor(l.status) }"></span>
        <div class="log-body">
          <div class="log-head">
            <span class="log-status">{{ statusLabel(l.status) }}</span>
            <span class="log-time">{{ formatDateTime(l.ranAt) }}</span>
          </div>
          <div class="log-meta">{{ agentLabel(l.agent) }} · {{ l.trigger }} · {{ l.durationMs }}ms</div>
          <div class="log-io"><span class="io-k">输入</span>{{ l.inputSummary }}</div>
          <div class="log-io"><span class="io-k">结果</span>{{ l.result }}</div>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import type { SkillConfig, SkillRunLog } from '../../../core/types'
  import { getLogs } from '../../../core/skills/skillService'
  import { formatDateTime } from '../../../core/util/time'
  import { agentLabel } from './skillMeta'

  const props = defineProps<{ skill: SkillConfig }>()

  const logs = ref<SkillRunLog[]>([])
  const loading = ref(false)

  /** 状态颜色 */
  function statusColor(s: SkillRunLog['status']): string {
    if (s === 'success') return '#22c55e'
    if (s === 'failed' || s === 'timeout') return '#f56c6c'
    if (s === 'rejected' || s === 'canceled') return '#9aa4b2'
    return '#d97706'
  }

  /** 状态中文 */
  function statusLabel(s: SkillRunLog['status']): string {
    const map: Record<SkillRunLog['status'], string> = {
      success: '成功',
      failed: '失败',
      rejected: '已拒绝',
      awaiting: '待处理',
      canceled: '已取消',
      timeout: '超时'
    }
    return map[s]
  }

  /** 切换技能时重新加载其日志 */
  watch(
    () => props.skill.id,
    async (id) => {
      loading.value = true
      try {
        logs.value = await getLogs(id)
      } finally {
        loading.value = false
      }
    },
    { immediate: true }
  )
</script>

<style scoped>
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
