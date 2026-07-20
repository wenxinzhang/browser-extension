<!--
  技能分类面板（左栏）
  全部 + 6 个分类，右侧显示动态数量。点击切换 useSkillsAdmin.category。
-->
<template>
  <nav class="category-panel" aria-label="技能分类">
    <button
      v-for="c in items"
      :key="c.value"
      class="cat-item"
      :class="{ active: category === c.value }"
      type="button"
      @click="setCategory(c.value)"
    >
      <span class="cat-label">{{ c.label }}</span>
      <span class="cat-count">{{ categoryCounts[c.value] }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
  import { useSkillsAdmin, type CategoryFilter } from './useSkillsAdmin'

  const { category, categoryCounts, setCategory } = useSkillsAdmin()

  /** 分类项（顺序对齐参考图） */
  const items: { value: CategoryFilter; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'query', label: '查询类' },
    { value: 'generation', label: '生成类' },
    { value: 'operation', label: '操作类' },
    { value: 'cli', label: 'CLI 操作类' },
    { value: 'decision', label: '规则/决策类' },
    { value: 'workflow', label: '工作流编排' }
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

  .cat-item:hover {
    background: var(--set-hover-bg);
  }

  .cat-item.active {
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .cat-count {
    padding: 1px 8px;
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
