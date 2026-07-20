<!--
  多选下拉：从 options（真实资源）中勾选 id 集合。v-model 绑定 string[]。
  展开面板列出全部选项 + 复选框；已选项以标签展示在收起状态。
-->
<template>
  <div ref="root" class="multi" :class="{ open }">
    <button class="control" type="button" @click="open = !open">
      <span v-if="modelValue.length === 0" class="ph">{{ placeholder }}</span>
      <span v-else class="chips">
        <span v-for="id in modelValue" :key="id" class="chip">{{ nameOf(id) }}</span>
      </span>
      <ChevronDownIcon :size="16" class="caret" />
    </button>
    <div v-if="open" class="panel">
      <div v-if="options.length === 0" class="empty">暂无可选项</div>
      <label v-for="o in options" :key="o.id" class="opt">
        <input type="checkbox" :checked="modelValue.includes(o.id)" @change="toggle(o.id)" />
        <span class="opt-name">{{ o.name }}</span>
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, onMounted, onUnmounted } from 'vue'
  import type { ScopeOption } from './scopeOptions'
  import { ChevronDownIcon } from '../../../../sidepanel/ui/icons'

  const props = defineProps<{ modelValue: string[]; options: ScopeOption[]; placeholder?: string }>()
  const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

  const open = ref(false)
  const root = ref<HTMLElement | null>(null)

  /** 点击组件外部时收起面板 */
  function onDocClick(e: MouseEvent): void {
    if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
  }
  onMounted(() => document.addEventListener('click', onDocClick, true))
  onUnmounted(() => document.removeEventListener('click', onDocClick, true))

  /** id → 展示名（找不到回退 id 本身，兼容已删除资源） */
  function nameOf(id: string): string {
    return props.options.find((o) => o.id === id)?.name ?? id
  }

  /** 勾选/取消 */
  function toggle(id: string): void {
    const next = props.modelValue.includes(id)
      ? props.modelValue.filter((x) => x !== id)
      : [...props.modelValue, id]
    emit('update:modelValue', next)
  }
</script>

<style scoped>
  .multi {
    position: relative;
  }

  .control {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 36px;
    padding: 5px 10px;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .multi.open .control {
    border-color: var(--set-primary);
  }

  .ph {
    flex: 1;
    color: var(--set-text-placeholder);
  }

  .chips {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 4px;
  }

  .chip {
    padding: 1px 8px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-hover-bg);
    border-radius: 6px;
  }

  .caret {
    flex-shrink: 0;
    color: var(--set-text-secondary);
  }

  .panel {
    position: absolute;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-height: 220px;
    margin-top: 4px;
    overflow-y: auto;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 12%);
  }

  .empty {
    padding: 14px;
    font-size: 12px;
    color: var(--set-text-placeholder);
    text-align: center;
  }

  .opt {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 8px 12px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .opt:hover {
    background: var(--set-hover-bg);
  }

  .opt-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
