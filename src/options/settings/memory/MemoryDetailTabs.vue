<!--
  记忆详情页签
  4 个页签：内容预览 / 修改记录 / 关联记忆 / 权限设置。页签只属于详情面板，不占页面顶部。
  各页签内容分别由 MemoryContentPreview / MemoryChangeLogs / MemoryRelations / MemoryPermissions 渲染。
-->
<template>
  <div class="detail-tabs">
    <nav class="tab-bar" role="tablist">
      <button
        v-for="t in tabs"
        :key="t.key"
        class="tab"
        :class="{ active: active === t.key }"
        type="button"
        role="tab"
        :aria-selected="active === t.key"
        @click="active = t.key"
      >
        {{ t.label }}
      </button>
    </nav>

    <div class="tab-panel" role="tabpanel">
      <MemoryContentPreview v-if="active === 'content'" :content="file.content" />
      <MemoryChangeLogs v-else-if="active === 'changelog'" :file-id="file.id" />
      <MemoryRelations v-else-if="active === 'relations'" :file="file" />
      <MemoryPermissions v-else :file="file" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import type { MemoryFile } from '../../../core/types'
  import MemoryContentPreview from './MemoryContentPreview.vue'
  import MemoryChangeLogs from './MemoryChangeLogs.vue'
  import MemoryRelations from './MemoryRelations.vue'
  import MemoryPermissions from './MemoryPermissions.vue'

  defineProps<{
    /** 当前文件 */
    file: MemoryFile
  }>()

  /** 页签标识 */
  type TabKey = 'content' | 'changelog' | 'relations' | 'permissions'

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'content', label: '内容预览' },
    { key: 'changelog', label: '修改记录' },
    { key: 'relations', label: '关联记忆' },
    { key: 'permissions', label: '权限设置' }
  ]

  /** 当前页签 */
  const active = ref<TabKey>('content')
</script>

<style scoped>
  .detail-tabs {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .tab-bar {
    display: flex;
    gap: 4px;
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

  .tab:hover {
    color: var(--set-text-primary);
  }

  .tab.active {
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }
</style>
