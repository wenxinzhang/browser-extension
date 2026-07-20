<!--
  工具统计卡片（4 张）
  全部工具 / 已启用 / 高风险 / 今日调用。数值全部由 useToolsAdmin.overview 动态计算。
  前 3 张点击可联动筛选（全部/已启用/高风险）；今日调用只读。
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
        <component :is="c.icon" :size="18" />
      </span>
      <span class="stat-body">
        <span class="stat-value">{{ c.value }}</span>
        <span class="stat-label">{{ c.label }}</span>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import { useToolsAdmin } from './useToolsAdmin'
  import {
    BoxIcon,
    CheckCircleIcon,
    AlertTriangleIcon,
    BarChartIcon
  } from '../../../sidepanel/ui/icons'

  const { overview, statusFilter, riskFilter, category, onFilterChanged, setCategory } =
    useToolsAdmin()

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

  /** 清掉分类/风险/状态筛选（点"全部"时） */
  function resetToAll(): void {
    setCategory('all')
    statusFilter.value = 'all'
    riskFilter.value = 'all'
    onFilterChanged()
  }

  /** 只看已启用 */
  function filterEnabled(): void {
    statusFilter.value = statusFilter.value === 'enabled' ? 'all' : 'enabled'
    onFilterChanged()
  }

  /** 只看高风险（L3 及以上聚合） */
  function filterHighRisk(): void {
    riskFilter.value = riskFilter.value === 'high' ? 'all' : 'high'
    onFilterChanged()
  }

  const cards = computed<Card[]>(() => [
    {
      key: 'total',
      label: '全部工具',
      value: String(overview.value.total),
      icon: BoxIcon,
      color: '#246bfd',
      tint: '#eaf1ff',
      active: category.value === 'all' && statusFilter.value === 'all' && riskFilter.value === 'all',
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
      key: 'highRisk',
      label: '高风险',
      value: String(overview.value.highRisk),
      icon: AlertTriangleIcon,
      color: '#f56c6c',
      tint: '#fdeeee',
      active: riskFilter.value === 'high',
      onClick: filterHighRisk
    },
    {
      key: 'invocations',
      label: '今日调用',
      value: String(overview.value.invocationsToday),
      icon: BarChartIcon,
      color: '#8b5cf6',
      tint: '#f2ecfe'
    }
  ])
</script>

<style scoped>
  .overview {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
  }

  .stat-card {
    display: flex;
    gap: 12px;
    align-items: center;
    min-width: 0;
    padding: 14px 16px;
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
    width: 40px;
    height: 40px;
    border-radius: 10px;
  }

  .stat-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .stat-value {
    font-size: 22px;
    font-weight: 700;
    line-height: 1.1;
    color: var(--set-text-primary);
  }

  .stat-label {
    margin-top: 2px;
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 侧边栏挤压视口变窄时：保持 4 卡一行、布局不下移、不回流，
     仅按比例收缩卡片内边距/图标/字号，让整行随容器等比缩小。 */
  @container tools-page (max-width: 1040px) {
    .overview {
      gap: 10px;
    }

    .stat-card {
      gap: 10px;
      padding: 12px;
    }

    .stat-icon {
      width: 34px;
      height: 34px;
    }

    .stat-value {
      font-size: 19px;
    }
  }

  @container tools-page (max-width: 840px) {
    .overview {
      gap: 8px;
    }

    .stat-card {
      gap: 8px;
      padding: 10px;
    }

    .stat-icon {
      width: 30px;
      height: 30px;
      border-radius: 8px;
    }

    .stat-value {
      font-size: 17px;
    }

    .stat-label {
      font-size: 11px;
    }
  }

  /* 极窄兜底：容器窄到 4 卡再缩也放不下时才降列 */
  @container tools-page (max-width: 560px) {
    .overview {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
