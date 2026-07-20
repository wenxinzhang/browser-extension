<!--
  记忆中心统计卡片（5 张）
  记忆文件 / 待确认 / 最近更新 / 命中率 / 高风险。数值全部由 useMemoryCenter.overview 动态计算。
-->
<template>
  <div class="overview">
    <div v-for="c in cards" :key="c.key" class="stat-card">
      <span class="stat-icon" :style="{ background: c.tint, color: c.color }">
        <component :is="c.icon" :size="18" />
      </span>
      <span class="stat-body">
        <span class="stat-value">{{ c.value }}</span>
        <span class="stat-label">{{ c.label }}</span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import { useMemoryCenter } from './useMemoryCenter'
  import { formatRelative } from '../../../core/util/time'
  import {
    FolderIcon,
    SparkIcon,
    ClockIcon,
    TargetIcon,
    AlertTriangleIcon
  } from '../../../sidepanel/ui/icons'

  const { overview } = useMemoryCenter()

  /** 一张卡片定义 */
  interface Card {
    key: string
    label: string
    value: string
    icon: Component
    color: string
    tint: string
  }

  const cards = computed<Card[]>(() => [
    {
      key: 'total',
      label: '记忆文件',
      value: String(overview.value.total),
      icon: FolderIcon,
      color: 'var(--set-primary)',
      tint: 'var(--set-primary-light)'
    },
    {
      key: 'pending',
      label: '待确认记忆',
      value: String(overview.value.pendingCount),
      icon: SparkIcon,
      color: '#8b5cf6',
      tint: '#f2ecfe'
    },
    {
      key: 'updated',
      label: '最近更新',
      value: overview.value.lastUpdated ? formatRelative(overview.value.lastUpdated) : '—',
      icon: ClockIcon,
      color: '#0ea5e9',
      tint: '#e6f6fe'
    },
    {
      key: 'hitRate',
      label: '记忆命中率',
      value: overview.value.hitRate === null ? '—' : `${(overview.value.hitRate * 100).toFixed(0)}%`,
      icon: TargetIcon,
      color: 'var(--set-success)',
      tint: '#e9faf0'
    },
    {
      key: 'highRisk',
      label: '高风险记忆',
      value: String(overview.value.highRisk),
      icon: AlertTriangleIcon,
      color: 'var(--set-danger)',
      tint: '#fdeeee'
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
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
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
  @container mem-page (max-width: 1040px) {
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

  @container mem-page (max-width: 840px) {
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
  @container mem-page (max-width: 620px) {
    .overview {
      grid-template-columns: repeat(3, 1fr);
    }
  }
</style>
