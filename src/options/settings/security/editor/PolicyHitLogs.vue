<!--
  编辑器·命中日志页签
  读取该策略的 security 类运行日志（metadata.policyId 匹配）。新建态无 id，提示保存后可见。
-->
<template>
  <div class="hits">
    <p v-if="!policyId" class="tip">保存策略后，命中记录将显示在这里。</p>
    <template v-else>
      <p class="tip">
        显示该策略触发的安全事件（命中/拦截/需审批）。运行时命中会实时写入并在此累积。
      </p>
      <div v-if="loading" class="state">加载中…</div>
      <div v-else-if="logs.length === 0" class="state">暂无命中记录</div>
      <ul v-else class="list">
        <li v-for="l in logs" :key="l.id" class="item">
          <span class="dot" :class="statusClass(l.status)"></span>
          <div class="body">
            <div class="summary">{{ l.summary }}</div>
            <div class="time">{{ formatDateTime(l.startedAt) }}</div>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import type { RunLog, LogStatus } from '../../../../core/types'
  import { formatDateTime } from '../../../../core/util/time'
  import * as policyService from '../../../../core/security/policyRuleService'

  const props = defineProps<{ policyId: string | null }>()

  const logs = ref<RunLog[]>([])
  const loading = ref(false)

  /** 载入命中日志（有 id 才查） */
  async function load(): Promise<void> {
    if (!props.policyId) {
      logs.value = []
      return
    }
    loading.value = true
    try {
      logs.value = await policyService.getHitLogs(props.policyId)
    } finally {
      loading.value = false
    }
  }

  watch(() => props.policyId, load, { immediate: true })

  /** 状态点配色 */
  function statusClass(status: LogStatus): string {
    if (status === 'failed') return 'danger'
    if (status === 'pending_approval' || status === 'rejected') return 'warn'
    return 'ok'
  }
</script>

<style scoped>
  .hits {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .tip {
    padding: 10px 12px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 8px;
  }

  .state {
    padding: 32px 8px;
    font-size: 13px;
    color: var(--set-text-placeholder);
    text-align: center;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 10px 8px;
    border-bottom: 1px solid var(--set-border);
  }

  .dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
  }

  .dot.ok {
    background: #16a34a;
  }

  .dot.warn {
    background: #d97706;
  }

  .dot.danger {
    background: #dc2626;
  }

  .body {
    min-width: 0;
  }

  .summary {
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .time {
    margin-top: 2px;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }
</style>
