<!--
  工具分类面板（左栏）
  全部 + 7 个分类，右侧显示动态数量。点击切换 useToolsAdmin.category。
-->
<template>
  <nav class="category-panel" aria-label="工具分类">
    <button
      v-for="c in items"
      :key="c.value"
      class="cat-item"
      :class="{ active: category === c.value }"
      type="button"
      @click="setCategory(c.value)"
    >
      <span class="cat-lead">
        <component :is="c.icon" :size="16" class="cat-icon" />
        <span class="cat-label">{{ c.label }}</span>
      </span>
      <span class="cat-count">{{ categoryCounts[c.value] }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
  import { type Component } from 'vue'
  import { useToolsAdmin, type CategoryFilter } from './useToolsAdmin'
  import { CATEGORY_ORDER, CATEGORY_META } from './toolMeta'
  import { BoxIcon } from '../../../sidepanel/ui/icons'

  const { category, categoryCounts, setCategory } = useToolsAdmin()

  /** 分类项：全部（Box 图标）+ 按 CATEGORY_ORDER 展开，标签与图标走 CATEGORY_META */
  const items: { value: CategoryFilter; label: string; icon: Component }[] = [
    { value: 'all', label: '全部', icon: BoxIcon },
    ...CATEGORY_ORDER.map((c) => ({
      value: c as CategoryFilter,
      label: CATEGORY_META[c].label,
      icon: CATEGORY_META[c].icon
    }))
  ]
</script>

<style scoped>
  .category-panel {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .cat-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  /* 图标 + 标签：占据剩余宽度，标签过长时省略而不挤压计数徽章 */
  .cat-lead {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .cat-icon {
    flex-shrink: 0;
  }

  .cat-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cat-item:hover {
    background: var(--set-hover-bg);
  }

  .cat-item.active {
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .cat-count {
    flex-shrink: 0;
    padding: 1px 8px;
    margin-left: 8px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 999px;
  }

  .cat-item.active .cat-count {
    color: var(--set-primary);
    background: var(--set-card-bg);
  }
</style>
