<!--
  设置页左侧单个导航项
  选中态：浅蓝底 + 主色文字/图标；hover：浅灰底。图标来自内联 SVG 图标集。
-->
<template>
  <button
    class="nav-item"
    :class="{ active }"
    type="button"
    :aria-current="active ? 'page' : undefined"
    @click="$emit('select')"
  >
    <component :is="icon" class="nav-icon" :size="18" />
    <span class="nav-label">{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
  import type { Component } from 'vue'

  defineProps<{
    /** 导航项文案 */
    label: string
    /** 图标组件 */
    icon: Component
    /** 是否选中 */
    active: boolean
  }>()

  defineEmits<{
    /** 点击选中 */
    (e: 'select'): void
  }>()
</script>

<style scoped>
  .nav-item {
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    height: 48px;
    padding: 0 14px;
    font-size: 14px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 10px;
    transition:
      background 0.15s,
      color 0.15s;
  }

  .nav-item:hover {
    color: var(--set-text-primary);
    background: var(--set-hover-bg);
  }

  .nav-item.active {
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .nav-icon {
    flex-shrink: 0;
  }

  .nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
