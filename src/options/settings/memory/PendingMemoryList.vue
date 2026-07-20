<!--
  待确认记忆列表
  标题 + 数量徽标；逐条展示待确认记忆，支持确认/忽略。无待确认时整块不渲染。
-->
<template>
  <div v-if="pending.length" class="pending-card">
    <div class="card-head">
      <span class="head-title">待确认记忆</span>
      <span class="badge">{{ pending.length }}</span>
    </div>
    <p class="card-desc">对话中抽取或模型建议的记忆，确认后写入目标文件。</p>
    <ul class="pending-ul">
      <li v-for="p in pending" :key="p.id">
        <PendingMemoryItem
          :item="p"
          :files="files"
          :busy="busyId === p.id"
          @confirm="onConfirm"
          @ignore="onIgnore"
        />
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { useMemoryCenter } from './useMemoryCenter'
  import PendingMemoryItem from './PendingMemoryItem.vue'

  const { pending, files, confirmPending, ignorePending } = useMemoryCenter()

  /** 正在处理的待确认记忆 ID（防重复点击，避免重复写入） */
  const busyId = ref<string | null>(null)

  /** 确认写入（处理中禁用按钮；错误由 composable 的 guard 捕获并展示在页头 error 条） */
  async function onConfirm(id: string): Promise<void> {
    if (busyId.value) return
    busyId.value = id
    try {
      await confirmPending(id)
    } finally {
      busyId.value = null
    }
  }

  /** 忽略（同样加处理中保护） */
  async function onIgnore(id: string): Promise<void> {
    if (busyId.value) return
    busyId.value = id
    try {
      await ignorePending(id)
    } finally {
      busyId.value = null
    }
  }
</script>

<style scoped>
  .pending-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .card-head {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .head-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    font-size: 12px;
    color: #fff;
    background: var(--set-primary);
    border-radius: 10px;
  }

  .card-desc {
    margin: 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .pending-ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }
</style>
