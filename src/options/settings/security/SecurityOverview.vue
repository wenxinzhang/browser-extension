<!--
  安全策略统计卡片（4 张）
  启用策略数 / 今日拦截次数 / 安全评分 / 已保护资源。数值全部由 useSecurityPolicies.stats 动态计算。
-->
<template>
  <div class="overview">
    <div v-for="c in cards" :key="c.key" class="stat-card">
      <span class="stat-icon" :style="{ background: c.tint, color: c.color }">
        <component :is="c.icon" :size="18" />
      </span>
      <span class="stat-body">
        <span class="stat-value">
          {{ c.value }}<span v-if="c.unit" class="stat-unit">{{ c.unit }}</span>
          <span v-if="c.badge" class="stat-badge" :style="{ color: c.badge.color, background: hexToRgba(c.badge.color, 0.12) }">{{ c.badge.text }}</span>
        </span>
        <span class="stat-label">{{ c.label }}</span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import { useSecurityPolicies } from './useSecurityPolicies'
  import { hexToRgba } from './securityMeta'
  import {
    ShieldCheckIcon,
    AlertTriangleIcon,
    PieChartIcon
  } from '../../../sidepanel/ui/icons'

  const { stats } = useSecurityPolicies()

  /** 一张卡片定义 */
  interface Card {
    key: string
    label: string
    value: string
    /** 数值单位后缀（个/次/分），可选 */
    unit?: string
    /** 评级徽章（如安全评分「优秀」），可选 */
    badge?: { text: string; color: string }
    icon: Component
    color: string
    tint: string
  }

  /** 安全评分 → 评级徽章（诚实分档，与评分数值联动） */
  function scoreRating(score: number): { text: string; color: string } {
    if (score >= 90) return { text: '优秀', color: '#16a34a' }
    if (score >= 75) return { text: '良好', color: '#2563eb' }
    if (score >= 60) return { text: '中等', color: '#d97706' }
    return { text: '偏低', color: '#dc2626' }
  }

  const cards = computed<Card[]>(() => [
    {
      key: 'enabled',
      label: '启用策略数',
      value: stats.value.enabledCount.toLocaleString(),
      unit: '个',
      icon: ShieldCheckIcon,
      color: '#2563eb',
      tint: 'rgba(37, 99, 235, 0.12)'
    },
    {
      key: 'blocked',
      label: '今日拦截次数',
      value: stats.value.blockedToday.toLocaleString(),
      unit: '次',
      icon: AlertTriangleIcon,
      color: '#d97706',
      tint: 'rgba(217, 119, 6, 0.12)'
    },
    {
      key: 'score',
      label: '安全评分',
      value: String(stats.value.securityScore),
      unit: '分',
      badge: scoreRating(stats.value.securityScore),
      icon: ShieldCheckIcon,
      color: '#16a34a',
      tint: 'rgba(22, 163, 74, 0.12)'
    },
    {
      key: 'resources',
      label: '已保护资源',
      value: stats.value.protectedResourceCount.toLocaleString(),
      unit: '个',
      icon: PieChartIcon,
      color: '#7c3aed',
      tint: 'rgba(124, 58, 237, 0.12)'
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
    display: flex;
    align-items: baseline;
    gap: 4px;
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

  /* 单位后缀：跟随数值但更小更淡 */
  .stat-unit {
    font-size: 13px;
    font-weight: 500;
    color: var(--set-text-secondary);
  }

  /* 评级徽章（如安全评分「优秀」） */
  .stat-badge {
    align-self: center;
    margin-left: 2px;
    padding: 1px 7px;
    font-size: 11px;
    font-weight: 500;
    border-radius: 10px;
  }

  /* 侧边栏挤压视口变窄时：保持 4 卡一行、布局不下移、不回流，
     仅按比例收缩卡片内边距/图标/字号，让整行随容器等比缩小。 */
  @container security-page (max-width: 1040px) {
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

  @container security-page (max-width: 840px) {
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

    .stat-unit {
      font-size: 12px;
    }
  }

  /* 极窄兜底：容器窄到 4 卡再缩也放不下时才降列 */
  @container security-page (max-width: 560px) {
    .overview {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
