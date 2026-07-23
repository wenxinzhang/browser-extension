<!--
  Skills 统计卡片（3 张）
  全部技能 / 已启用 / 待更新。数值全部由 useSkillsAdmin.overview 动态计算。
  全部/已启用可点击联动筛选（重置回全部 / 只看已启用）。
-->
<template>
  <div class="overview">
    <button
      v-for="c in cards"
      :key="c.key"
      class="stat-card"
      :class="{ clickable: c.onClick, active: c.active }"
      type="button"
      :disabled="!c.onClick"
      @click="c.onClick && c.onClick()"
    >
      <span class="stat-icon" :style="{ background: c.tint, color: c.color }">
        <component :is="c.icon" :size="20" />
      </span>
      <span class="stat-body">
        <span class="stat-label">{{ c.label }}</span>
        <span class="stat-value">{{ c.value }}</span>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { BoxIcon, CheckCircleIcon, RefreshIcon } from '../../../sidepanel/ui/icons'

  const { overview, statusFilter, category, sourceFilter, onFilterChanged, setCategory } =
    useSkillsAdmin()

  /** 一张卡片定义 */
  interface Card {
    key: string
    label: string
    value: string
    icon: Component
    color: string
    tint: string
    active?: boolean
    onClick?: () => void
  }

  /** 清掉状态/来源筛选（点“全部技能”时） */
  function resetToAll(): void {
    setCategory('all')
    statusFilter.value = 'all'
    sourceFilter.value = 'all'
    onFilterChanged()
  }

  /** 只看已启用（再次点击取消） */
  function filterEnabled(): void {
    statusFilter.value = statusFilter.value === 'enabled' ? 'all' : 'enabled'
    onFilterChanged()
  }

  const cards = computed<Card[]>(() => [
    {
      key: 'total',
      label: '全部技能',
      value: String(overview.value.total),
      icon: BoxIcon,
      color: '#246bfd',
      tint: '#eaf1ff',
      active:
        category.value === 'all' && statusFilter.value === 'all' && sourceFilter.value === 'all',
      onClick: resetToAll
    },
    {
      key: 'enabled',
      label: '已启用',
      value: String(overview.value.enabled),
      icon: CheckCircleIcon,
      color: '#22c55e',
      tint: '#e9faf0',
      active: statusFilter.value === 'enabled',
      onClick: filterEnabled
    },
    {
      key: 'pending',
      label: '待更新',
      value: String(overview.value.pending),
      icon: RefreshIcon,
      color: '#f59e0b',
      tint: '#fef4e6'
    }
  ])
</script>

<style scoped>
  .overview {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }

  .stat-card {
    display: flex;
    gap: 14px;
    align-items: center;
    min-width: 0;
    padding: 20px 24px;
    text-align: left;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .stat-card.clickable {
    cursor: pointer;
    transition: border-color 0.15s, box-shadow 0.15s;
  }

  .stat-card.clickable:hover {
    border-color: var(--set-primary);
  }

  .stat-card.active {
    border-color: var(--set-primary);
    box-shadow: 0 0 0 2px var(--set-primary-light);
  }

  .stat-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 12px;
  }

  .stat-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .stat-label {
    overflow: hidden;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stat-value {
    margin-top: 4px;
    font-size: 28px;
    font-weight: 700;
    line-height: 1.1;
    color: var(--set-text-primary);
  }

  /* 容器变窄时：保持 3 卡一行，按比例收缩内边距/图标/字号。 */
  @container skills-page (max-width: 860px) {
    .overview {
      gap: 12px;
    }

    .stat-card {
      gap: 12px;
      padding: 16px;
    }

    .stat-icon {
      width: 42px;
      height: 42px;
    }

    .stat-value {
      font-size: 24px;
    }
  }

  /* 极窄兜底：3 卡再缩也放不下时降为单列堆叠。 */
  @container skills-page (max-width: 560px) {
    .overview {
      grid-template-columns: 1fr;
    }
  }
</style>
