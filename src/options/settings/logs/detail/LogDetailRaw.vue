<!--
  详情抽屉 · 原始数据页签
  以格式化 JSON 展示日志完整对象（已脱敏字段），支持复制。
-->
<template>
  <div class="raw">
    <div class="raw-bar">
      <button class="copy-btn" type="button" @click="copy">
        <CopyIcon :size="14" />
        {{ copied ? '已复制' : '复制 JSON' }}
      </button>
    </div>
    <pre class="raw-body">{{ json }}</pre>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { RunLog } from '../../../../core/types'
  import { CopyIcon } from '../../../../sidepanel/ui/icons'

  const props = defineProps<{ log: RunLog }>()

  const json = computed(() => JSON.stringify(props.log, null, 2))
  const copied = ref(false)

  /** 复制 JSON 到剪贴板 */
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(json.value)
      copied.value = true
      setTimeout(() => (copied.value = false), 1500)
    } catch {
      // 剪贴板不可用时静默（非关键路径）
    }
  }
</script>

<style scoped>
  .raw {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .raw-bar {
    display: flex;
    justify-content: flex-end;
  }

  .copy-btn {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    height: 30px;
    padding: 0 12px;
    font-size: 12px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .copy-btn:hover {
    background: var(--set-hover-bg);
  }

  .raw-body {
    max-height: 420px;
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-primary);
    white-space: pre;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }
</style>
