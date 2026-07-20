<!--
  运行日志统计卡片（5 张）
  今日日志条数 / 今日错误数 / 平均响应时间 / 成功率 / 日志保留天数。
  数值全部由 useRunLogs.stats 动态计算（今日维度）；今日错误数点击联动到「错误」分类。
-->
<template>
  <div class="overview">
    <button
      v-for="c in cards"
      :key="c.key"
      class="stat-card"
      :class="{ clickable: !!c.onClick, active: c.active }"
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
  import { useRunLogs } from './useRunLogs'
  import { formatDuration } from './logMeta'
  import {
    FileIcon,
    AlertTriangleIcon,
    ClockIcon,
    PieChartIcon,
    CalendarIcon
  } from '../../../sidepanel/ui/icons'

  const { stats, category, setCategory, onFilterChanged } = useRunLogs()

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

  /** 点击「今日错误数」联动到错误分类 */
  function filterErrors(): void {
    setCategory('error')
    onFilterChanged()
  }

  const cards = computed<Card[]>(() => [
    {
      key: 'total',
      label: '今日日志条数',
      value: stats.value.todayTotal.toLocaleString(),
      icon: FileIcon,
      color: '#2563eb',
      tint: 'rgba(37, 99, 235, 0.12)'
    },
    {
      key: 'errors',
      label: '今日错误数',
      value: stats.value.todayErrors.toLocaleString(),
      icon: AlertTriangleIcon,
      color: '#dc2626',
      tint: 'rgba(220, 38, 38, 0.12)',
      active: category.value === 'error',
      onClick: filterErrors
    },
    {
      key: 'avg',
      label: '平均响应时间',
      value: formatDuration(stats.value.avgDurationMs),
      icon: ClockIcon,
      color: '#16a34a',
      tint: 'rgba(22, 163, 74, 0.12)'
    },
    {
      key: 'rate',
      label: '成功率',
      value: `${(stats.value.successRate * 100).toFixed(1)}%`,
      icon: PieChartIcon,
      color: '#7c3aed',
      tint: 'rgba(124, 58, 237, 0.12)'
    },
    {
      key: 'retention',
      label: '日志保留天数',
      value: `${stats.value.retentionDays} 天`,
      icon: CalendarIcon,
      color: '#d97706',
      tint: 'rgba(217, 119, 6, 0.12)'
    }
  ])
</script>

<style scoped>
  .overview {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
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

  /* 侧边栏挤压视口变窄时：保持 5 卡一行、布局不下移、不回流，
     仅按比例收缩卡片内边距/图标/字号，让整行随容器等比缩小。 */
  @container run-log-page (max-width: 1040px) {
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

  @container run-log-page (max-width: 840px) {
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

  /* 极窄兜底：容器窄到 5 卡再缩也放不下时才降列 */
  @container run-log-page (max-width: 620px) {
    .overview {
      grid-template-columns: repeat(3, 1fr);
    }
  }
</style>
