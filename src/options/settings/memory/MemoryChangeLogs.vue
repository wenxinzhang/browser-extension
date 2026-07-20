<!--
  修改记录页签
  按文件加载修改记录（倒序），支持按类型筛选。时间/版本/操作者/类型/摘要/来源。
-->
<template>
  <div class="changelogs">
    <div class="cl-head">
      <span class="cl-title">修改记录</span>
      <select v-model="typeFilter" class="cl-filter" aria-label="按类型筛选">
        <option value="all">全部类型</option>
        <option v-for="t in typeOptions" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
    </div>

    <p v-if="loading" class="hint">加载中…</p>
    <p v-else-if="filtered.length === 0" class="hint">暂无修改记录</p>

    <ul v-else class="cl-list">
      <li v-for="log in filtered" :key="log.id" class="cl-item">
        <span class="cl-type" :class="`t-${log.type}`">{{ typeLabel(log.type) }}</span>
        <div class="cl-main">
          <p class="cl-summary">{{ log.summary }}</p>
          <div class="cl-meta">
            <span v-if="log.version">{{ log.version }}</span>
            <span>{{ log.operator }}</span>
            <span>{{ log.source }}</span>
            <span>{{ formatDateTime(log.createdAt) }}</span>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, watch, onMounted } from 'vue'
  import type { MemoryChangeLog, MemoryChangeType } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { useMemoryCenter } from './useMemoryCenter'

  const props = defineProps<{
    /** 当前文件 ID */
    fileId: string
  }>()

  const { getChangeLogs } = useMemoryCenter()

  /** 记录列表 */
  const logs = ref<MemoryChangeLog[]>([])
  /** 加载中 */
  const loading = ref(false)
  /** 类型筛选 */
  const typeFilter = ref<MemoryChangeType | 'all'>('all')

  /** 类型选项与中文标签 */
  const typeOptions: { value: MemoryChangeType; label: string }[] = [
    { value: 'create', label: '创建' },
    { value: 'edit', label: '编辑' },
    { value: 'restore', label: '版本恢复' },
    { value: 'toggle', label: '启停' },
    { value: 'permission', label: '权限' },
    { value: 'relation', label: '关联' },
    { value: 'delete', label: '删除' }
  ]

  /** 类型 → 标签 */
  function typeLabel(t: MemoryChangeType): string {
    return typeOptions.find((o) => o.value === t)?.label ?? t
  }

  /** 应用类型筛选后的记录 */
  const filtered = computed(() =>
    typeFilter.value === 'all' ? logs.value : logs.value.filter((l) => l.type === typeFilter.value)
  )

  /** 加载指定文件的记录 */
  async function load(id: string): Promise<void> {
    loading.value = true
    try {
      logs.value = await getChangeLogs(id)
    } catch {
      logs.value = []
    } finally {
      loading.value = false
    }
  }

  onMounted(() => load(props.fileId))
  watch(
    () => props.fileId,
    (id) => load(id)
  )
</script>

<style scoped>
  .cl-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .cl-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .cl-filter {
    padding: 5px 8px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .hint {
    padding: 30px 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .cl-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 360px;
    padding: 0;
    margin: 0;
    overflow-y: auto;
    list-style: none;
  }

  .cl-item {
    display: flex;
    gap: 10px;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .cl-type {
    flex-shrink: 0;
    align-self: flex-start;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 4px;
  }

  .cl-type.t-delete {
    color: var(--set-danger);
    background: #fdeeee;
  }

  .cl-type.t-restore {
    color: #f59e0b;
    background: #fef4e6;
  }

  .cl-main {
    min-width: 0;
  }

  .cl-summary {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .cl-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 4px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }
</style>
