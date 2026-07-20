<!--
  策略优先级标签：数字越小越靠前，按区间配色。
-->
<template>
  <span class="priority-tag" :style="{ color, background: tint }">
    P{{ priority }}
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { priorityColor, hexToRgba } from './securityMeta'

  const props = defineProps<{ priority: number }>()

  const color = computed(() => priorityColor(props.priority))
  const tint = computed(() => hexToRgba(color.value, 0.12))
</script>

<style scoped>
  .priority-tag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 22px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    border-radius: 6px;
  }
</style>
