<!--
  记忆详情面板（编排）
  未选中：空态提示。已选中：头部 + （编辑态显示编辑器 / 常态显示页签）+ 底部元数据。
  历史版本、模型建议以弹层/抽屉呈现（P5 填充其内容）。
-->
<template>
  <div class="detail-card">
    <p v-if="!selected" class="empty">从左侧选择一个记忆文件查看详情</p>

    <div v-else class="detail-body">
      <MemoryDetailHeader
        :file="selected"
        :editing="editing"
        @edit="editing = !editing"
        @versions="showVersions = true"
        @suggest="showSuggest = true"
        @toggle="onToggle"
      />

      <MemoryMarkdownEditor
        v-if="editing"
        :key="selected.id"
        :file="selected"
        @save="onSave"
      />
      <MemoryDetailTabs v-else :file="selected" />

      <MemoryDetailFooter :file="selected" />
    </div>

    <MemoryVersionDialog
      v-if="showVersions && selected"
      :file-id="selected.id"
      @close="showVersions = false"
    />
    <MemorySuggestionDrawer
      v-if="showSuggest && selected"
      :file-id="selected.id"
      @close="showSuggest = false"
    />
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import { useMemoryCenter } from './useMemoryCenter'
  import MemoryDetailHeader from './MemoryDetailHeader.vue'
  import MemoryDetailTabs from './MemoryDetailTabs.vue'
  import MemoryDetailFooter from './MemoryDetailFooter.vue'
  import MemoryMarkdownEditor from './MemoryMarkdownEditor.vue'
  import MemoryVersionDialog from './MemoryVersionDialog.vue'
  import MemorySuggestionDrawer from './MemorySuggestionDrawer.vue'

  const { selected, selectedId, editing, setEnabled, saveContent } = useMemoryCenter()

  /** 历史版本弹层开关 */
  const showVersions = ref(false)
  /** 模型建议抽屉开关 */
  const showSuggest = ref(false)

  // 切换文件时收起所有弹层，避免残留在新文件上下文
  watch(selectedId, () => {
    showVersions.value = false
    showSuggest.value = false
  })

  /** 启用/停用当前文件 */
  async function onToggle(enabled: boolean): Promise<void> {
    if (selected.value) await setEnabled(selected.value.id, enabled)
  }

  /**
   * 自动保存编辑内容（建新版本）。
   * fileId 由编辑器在卸载时携带自身快照传出——切换文件时 selected 已指向新文件，
   * 不能用 selected.value.id，否则会把旧内容写到新文件上。
   */
  async function onSave(fileId: string, content: string): Promise<void> {
    await saveContent(fileId, content)
  }
</script>

<style scoped>
  .detail-card {
    min-height: 420px;
    padding: 20px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .empty {
    padding: 120px 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .detail-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
</style>
