<!--
  详情抽屉 · 执行链路页签
  以同会话/同请求关联的日志按时间排列（无分布式 trace 基础设施，用 sessionId/requestId 近似）。
  当前日志高亮。点击某节点切换选中。
-->
<template>
  <div class="trace">
    <p v-if="loading" class="trace-hint">正在加载执行链路…</p>
    <p v-else-if="chain.length <= 1" class="trace-hint">
      该日志无可关联的执行链路（缺少会话/请求关联标识）。
    </p>
    <ol v-else class="trace-list">
      <li
        v-for="item in chain"
        :key="item.id"
        class="trace-node"
        :class="{ current: item.id === log.id }"
      >
        <button class="trace-btn" type="button" @click="$emit('select', item.id)">
          <span class="trace-dot" :style="{ background: statusMeta(item.status).color }"></span>
          <span class="trace-main">
            <span class="trace-summary">{{ item.summary }}</span>
            <span class="trace-meta">
              <LogTypeTag :category="item.category" />
              <span class="trace-time">{{ formatDateTime(item.startedAt) }}</span>
              <span class="trace-dur">{{ formatDuration(item.duration) }}</span>
            </span>
          </span>
        </button>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import type { RunLog } from '../../../../core/types'
  import { formatDateTime } from '../../../../core/util/time'
  import { formatDuration, statusMeta } from '../logMeta'
  import { getTrace } from '../../../../core/log/runLogService'
  import LogTypeTag from '../LogTypeTag.vue'

  const props = defineProps<{ log: RunLog }>()
  defineEmits<{ (e: 'select', id: string): void }>()

  const chain = ref<RunLog[]>([])
  const loading = ref(false)

  /** 载入链路（切换日志时重取） */
  async function loadChain(id: string): Promise<void> {
    loading.value = true
    try {
      chain.value = await getTrace(id)
    } catch {
      chain.value = [props.log]
    }
    loading.value = false
  }

  watch(() => props.log.id, (id) => void loadChain(id), { immediate: true })
</script>

<style scoped>
  .trace-hint {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-placeholder);
  }

  .trace-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .trace-btn {
    display: flex;
    gap: 10px;
    width: 100%;
    padding: 10px;
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 8px;
  }

  .trace-btn:hover {
    background: var(--set-hover-bg);
  }

  .trace-node.current .trace-btn {
    background: var(--set-primary-light);
    border-color: var(--set-primary);
  }

  .trace-dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
  }

  .trace-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .trace-summary {
    overflow: hidden;
    font-size: 13px;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .trace-meta {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: var(--set-text-secondary);
  }
</style>
