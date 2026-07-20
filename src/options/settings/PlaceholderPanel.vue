<!--
  占位分区：功能尚未实现时展示，明确告知"即将支持"，不伪造任何数据。
-->
<template>
  <div class="placeholder">
    <component :is="icon" class="placeholder-icon" :size="40" />
    <h2 class="placeholder-title">{{ title }}</h2>
    <p class="placeholder-desc">{{ desc }}</p>
    <span class="placeholder-badge">即将支持</span>
  </div>
</template>

<script setup lang="ts">
  import type { Component } from 'vue'

  defineProps<{
    /** 分区标题 */
    title: string
    /** 说明文字 */
    desc: string
    /** 分区图标 */
    icon: Component
  }>()
</script>

<style scoped>
  .placeholder {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
    justify-content: center;
    height: 60vh;
    text-align: center;
  }

  .placeholder-icon {
    color: var(--set-text-placeholder);
  }

  .placeholder-title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .placeholder-desc {
    max-width: 360px;
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-secondary);
  }

  .placeholder-badge {
    padding: 4px 12px;
    font-size: 12px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 999px;
  }
</style>
