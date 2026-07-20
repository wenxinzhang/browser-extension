<!--
  左侧「日志分类」面板
  按 CATEGORY_ORDER 列出各分类，含图标 + 名称 + 数量徽标；选中高亮。
  数量由 useRunLogs.categoryCounts 动态计算（联动其它筛选）。
-->
<template>
  <aside class="cat-panel">
    <h2 class="cat-title">日志分类</h2>
    <ul class="cat-list">
      <li v-for="c in items" :key="c.key">
        <button
          class="cat-item"
          :class="{ active: category === c.key }"
          type="button"
          @click="onPick(c.key)"
        >
          <span class="cat-icon" :style="{ color: c.color }">
            <component :is="c.icon" :size="16" />
          </span>
          <span class="cat-name">{{ c.label }}</span>
          <span class="cat-count" :class="{ danger: c.key === 'error' }">{{ c.count }}</span>
        </button>
      </li>
    </ul>
  </aside>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { LogCategory } from '../../../core/types'
  import { useRunLogs } from './useRunLogs'
  import { CATEGORY_META, CATEGORY_ORDER } from './logMeta'

  const { category, categoryCounts, setCategory } = useRunLogs()

  const items = computed(() =>
    CATEGORY_ORDER.map((key) => ({
      key,
      label: CATEGORY_META[key].label,
      icon: CATEGORY_META[key].icon,
      color: CATEGORY_META[key].color,
      count: categoryCounts.value[key] ?? 0
    }))
  )

  function onPick(c: LogCategory): void {
    setCategory(c)
  }
</script>

<style scoped>
  .cat-panel {
    flex-shrink: 0;
    width: 220px;
    padding: 14px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .cat-title {
    margin: 0 0 10px;
    padding: 0 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .cat-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .cat-item {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 9px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    text-align: left;
    cursor: pointer;
    background: transparent;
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

  .cat-icon {
    display: inline-flex;
    flex-shrink: 0;
  }

  .cat-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cat-count {
    flex-shrink: 0;
    min-width: 20px;
    padding: 1px 7px;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-align: center;
    background: var(--set-hover-bg);
    border-radius: 10px;
  }

  .cat-count.danger {
    color: #dc2626;
    background: rgba(220, 38, 38, 0.12);
  }

  .cat-item.active .cat-count {
    color: var(--set-primary);
    background: rgba(37, 99, 235, 0.14);
  }
</style>
