<!--
  技能分类面板（左栏）
  顶部标题「Skills 分类」；全部 Skills + 6 个分类，每项左侧图标、右侧动态数量。
  点击切换 useSkillsAdmin.category。
-->
<template>
  <nav class="category-panel" aria-label="技能分类">
    <p class="panel-title">Skills 分类</p>
    <button
      v-for="c in items"
      :key="c.value"
      class="cat-item"
      :class="{ active: category === c.value }"
      type="button"
      @click="setCategory(c.value)"
    >
      <span class="cat-main">
        <component :is="c.icon" :size="16" class="cat-icon" />
        <span class="cat-label">{{ c.label }}</span>
      </span>
      <span class="cat-count">{{ categoryCounts[c.value] }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
  import { type Component } from 'vue'
  import { useSkillsAdmin, type CategoryFilter } from './useSkillsAdmin'
  import {
    BoxIcon,
    SearchIcon,
    SparkIcon,
    SlidersIcon,
    SlashIcon,
    TargetIcon,
    ActivityIcon
  } from '../../../sidepanel/ui/icons'

  const { category, categoryCounts, setCategory } = useSkillsAdmin()

  /** 分类项（顺序与图标对齐设计图） */
  const items: { value: CategoryFilter; label: string; icon: Component }[] = [
    { value: 'all', label: '全部 Skills', icon: BoxIcon },
    { value: 'query', label: '查询类', icon: SearchIcon },
    { value: 'generation', label: '生成类', icon: SparkIcon },
    { value: 'operation', label: '操作类', icon: SlidersIcon },
    { value: 'cli', label: 'CLI 操作类', icon: SlashIcon },
    { value: 'decision', label: '规则/决策类', icon: TargetIcon },
    { value: 'workflow', label: '工作流编排', icon: ActivityIcon }
  ]
</script>

<style scoped>
  .category-panel {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 8px 8px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .panel-title {
    margin: 0 0 6px;
    padding: 0 8px;
    font-size: 14px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .cat-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .cat-main {
    display: flex;
    gap: 10px;
    align-items: center;
    min-width: 0;
  }

  .cat-icon {
    flex-shrink: 0;
    color: var(--set-text-placeholder);
  }

  .cat-item.active .cat-icon {
    color: var(--set-primary);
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
