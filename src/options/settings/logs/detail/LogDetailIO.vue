<!--
  详情抽屉 · 输入输出页签
  展示输入摘要 / 输出摘要 / 错误信息（均已脱敏 + 截断）。
-->
<template>
  <div class="io">
    <section class="io-block">
      <h4 class="io-title">输入摘要</h4>
      <pre v-if="log.inputSummary" class="io-body">{{ log.inputSummary }}</pre>
      <p v-else class="io-empty">无输入内容</p>
    </section>

    <section class="io-block">
      <h4 class="io-title">输出摘要</h4>
      <pre v-if="log.outputSummary" class="io-body">{{ log.outputSummary }}</pre>
      <p v-else class="io-empty">无输出内容</p>
    </section>

    <section v-if="log.errorMessage" class="io-block">
      <h4 class="io-title error">错误信息</h4>
      <pre class="io-body error">{{ log.errorCode ? `[${log.errorCode}] ` : '' }}{{ log.errorMessage }}</pre>
    </section>
  </div>
</template>

<script setup lang="ts">
  import type { RunLog } from '../../../../core/types'

  defineProps<{ log: RunLog }>()
</script>

<style scoped>
  .io {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .io-title {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .io-title.error {
    color: var(--set-danger);
  }

  .io-body {
    max-height: 240px;
    margin: 0;
    padding: 10px 12px;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    color: var(--set-text-primary);
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .io-body.error {
    color: var(--set-danger);
    background: rgba(220, 38, 38, 0.06);
    border-color: rgba(220, 38, 38, 0.24);
  }

  .io-empty {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-placeholder);
  }
</style>
