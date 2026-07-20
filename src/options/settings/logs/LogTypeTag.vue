<!--
  日志类型标签（对话/技能调用/工具执行/系统事件…），按分类语义配色。
-->
<template>
  <span class="type-tag" :style="{ color: meta.color, background: tint, borderColor: border }">
    {{ meta.label }}
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { LogCategory } from '../../../core/types'
  import { CATEGORY_META, hexToRgba } from './logMeta'

  const props = defineProps<{ category: LogCategory }>()

  const meta = computed(() => CATEGORY_META[props.category] ?? { label: props.category, color: '#64748b' })
  /** 由语义色派生浅底与边框（低透明度叠加） */
  const tint = computed(() => hexToRgba(meta.value.color, 0.1))
  const border = computed(() => hexToRgba(meta.value.color, 0.25))
</script>

<style scoped>
  .type-tag {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    border: 1px solid;
    border-radius: 6px;
  }
</style>
