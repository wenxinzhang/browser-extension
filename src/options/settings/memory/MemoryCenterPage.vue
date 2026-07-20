<!--
  记忆中心分区（编排）
  三区布局：页头 + 统计卡片 + 工作区（左：文件列表/待确认 · 右：详情面板）。
  P2 先搭外壳与数据加载并接入 Header/Overview；左右区在 P3/P4 填充真实组件。
-->
<template>
  <section class="mem-page">
    <MemoryPageHeader />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <MemoryOverview />

    <div class="mem-workspace">
      <div class="ws-left">
        <MemoryFileList @create="showCreate = true" />
        <PendingMemoryList />
      </div>
      <MemoryDetailPanel class="ws-detail" />
    </div>

    <MemoryCreateDialog v-if="showCreate" @close="showCreate = false" />
  </section>
</template>

<script setup lang="ts">
  import { onMounted, ref } from 'vue'
  import { useMemoryCenter } from './useMemoryCenter'
  import MemoryPageHeader from './MemoryPageHeader.vue'
  import MemoryOverview from './MemoryOverview.vue'
  import MemoryFileList from './MemoryFileList.vue'
  import PendingMemoryList from './PendingMemoryList.vue'
  import MemoryDetailPanel from './MemoryDetailPanel.vue'
  import MemoryCreateDialog from './MemoryCreateDialog.vue'

  const { error, loaded, load } = useMemoryCenter()

  /** 新建文件弹层开关 */
  const showCreate = ref(false)

  onMounted(() => {
    if (!loaded.value) void load()
  })
</script>

<style scoped>
  .mem-page {
    container-type: inline-size;
    container-name: mem-page;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .error-bar {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }

  /* 两栏：左侧文件列表+待确认（固定宽） / 右侧详情（弹性） */
  .mem-workspace {
    display: grid;
    grid-template-columns: 320px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .ws-left {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  /* 中等宽度（如聊天面板展开）：收窄左栏，保持左右并排 */
  @container mem-page (max-width: 960px) {
    .mem-workspace {
      grid-template-columns: 260px minmax(0, 1fr);
    }
  }

  /* 真正窄屏：详情降到下方，左栏占满 */
  @container mem-page (max-width: 720px) {
    .mem-workspace {
      grid-template-columns: 1fr;
    }
  }
</style>
