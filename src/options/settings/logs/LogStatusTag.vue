<!--
  日志状态标签（成功/失败/执行中/超时…），按状态语义配色的胶囊。
-->
<template>
  <span class="status-tag" :style="{ color: meta.color, background: tint }">
    <span class="dot" :style="{ background: meta.color }"></span>
    {{ meta.label }}
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { LogStatus } from '../../../core/types'
  import { statusMeta, hexToRgba } from './logMeta'

  const props = defineProps<{ status: LogStatus }>()

  const meta = computed(() => statusMeta(props.status))
  const tint = computed(() => hexToRgba(meta.value.color, 0.12))
</script>

<style scoped>
  .status-tag {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 22px;
    padding: 0 9px;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    border-radius: 11px;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
</style>
