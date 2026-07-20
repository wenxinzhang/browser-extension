<!--
  斜杠命令补全菜单
  输入框上方浮出的候选命令列表；键盘上下选择、Enter/Tab 补全或执行（键盘逻辑在 Composer 中）。
-->
<template>
  <div v-if="menuOpen && filtered.length" class="cmd-menu" role="listbox" aria-label="命令候选">
    <button
      v-for="(c, i) in filtered"
      :key="c.id"
      class="cmd-item"
      :class="{ active: i === activeIndex }"
      type="button"
      role="option"
      :aria-selected="i === activeIndex"
      @mouseenter="onHover(i)"
      @mousedown.prevent="onPick(c)"
    >
      <SlashIcon class="cmd-icon" :size="14" />
      <span class="cmd-label">{{ c.label }}</span>
      <span class="cmd-trigger">{{ c.trigger }}</span>
      <span class="cmd-hint">{{ c.hint }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
  import { useCommands } from '../composables/useCommands'
  import type { CommandItem } from '../commands/registry'
  import { SlashIcon } from './icons'

  const emit = defineEmits<{ pick: [item: CommandItem] }>()

  const { menuOpen, filtered, activeIndex } = useCommands()

  /** 悬停切换高亮 */
  function onHover(i: number): void {
    activeIndex.value = i
  }

  /** 点击选择一条命令 */
  function onPick(item: CommandItem): void {
    emit('pick', item)
  }
</script>

<style scoped>
  .cmd-menu {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 20;
    max-height: 240px;
    padding: 6px;
    overflow-y: auto;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
    box-shadow: var(--ag-shadow-pop);
  }

  .cmd-item {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    padding: 7px 10px;
    font-size: 13px;
    color: var(--ag-text-primary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: var(--ag-radius-input);
  }

  .cmd-item.active {
    background: var(--ag-primary-light);
  }

  .cmd-icon {
    flex-shrink: 0;
    color: var(--ag-primary);
  }

  .cmd-label {
    flex-shrink: 0;
    font-weight: 500;
  }

  .cmd-trigger {
    flex-shrink: 0;
    font-size: 11px;
    color: var(--ag-text-secondary);
  }

  .cmd-hint {
    flex: 1;
    overflow: hidden;
    font-size: 11px;
    color: var(--ag-text-placeholder);
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
