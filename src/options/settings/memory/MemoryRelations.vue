<!--
  关联记忆页签
  展示当前文件的关联；可新增关联（从其他文件选择）或取消关联。
  关联为双向：增删都会同步对端（服务层处理）。
-->
<template>
  <div class="relations">
    <div class="rel-head">
      <span class="rel-title">关联记忆</span>
      <div class="rel-add">
        <select v-model="pickId" class="rel-select" aria-label="选择要关联的文件">
          <option value="">选择文件…</option>
          <option v-for="f in candidates" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
        <button class="add-btn" type="button" :disabled="!pickId" @click="onAdd">
          <LinkIcon :size="14" />
          <span>关联</span>
        </button>
      </div>
    </div>

    <p v-if="related.length === 0" class="hint">暂无关联记忆</p>

    <ul v-else class="rel-list">
      <li v-for="f in related" :key="f.id" class="rel-item">
        <span class="rel-icon"><LinkIcon :size="14" /></span>
        <span class="rel-name">{{ f.name }}</span>
        <span class="rel-desc">{{ f.description }}</span>
        <button class="rm-btn" type="button" @click="onRemove(f.id)">取消</button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { MemoryFile } from '../../../core/types'
  import { useMemoryCenter } from './useMemoryCenter'
  import { LinkIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 当前文件 */
    file: MemoryFile
  }>()

  const { files, createRelation, removeRelation } = useMemoryCenter()

  /** 待关联选择 */
  const pickId = ref('')

  /** 已关联的文件对象列表 */
  const related = computed(() =>
    props.file.relatedMemoryIds
      .map((id) => files.value.find((f) => f.id === id))
      .filter((f): f is MemoryFile => Boolean(f))
  )

  /** 可关联候选：排除自身与已关联 */
  const candidates = computed(() =>
    files.value.filter((f) => f.id !== props.file.id && !props.file.relatedMemoryIds.includes(f.id))
  )

  /** 新增关联 */
  async function onAdd(): Promise<void> {
    if (!pickId.value) return
    await createRelation(props.file.id, pickId.value)
    pickId.value = ''
  }

  /** 取消关联 */
  async function onRemove(targetId: string): Promise<void> {
    await removeRelation(props.file.id, targetId)
  }
</script>

<style scoped>
  .rel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .rel-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .rel-add {
    display: flex;
    gap: 8px;
  }

  .rel-select {
    padding: 5px 8px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .add-btn {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 5px 10px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 7px;
  }

  .add-btn:disabled {
    cursor: not-allowed;
    background: var(--set-border-strong);
  }

  .hint {
    padding: 30px 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .rel-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .rel-item {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .rel-icon {
    display: flex;
    flex-shrink: 0;
    color: var(--set-primary);
  }

  .rel-name {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .rel-desc {
    flex: 1;
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .rm-btn {
    flex-shrink: 0;
    padding: 4px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .rm-btn:hover {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }
</style>
