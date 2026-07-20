<!--
  记忆内容预览
  把记忆文件的 Markdown 内容渲染为安全 HTML（renderMarkdown 内部 markdown-it html:false，防 XSS）。
-->
<template>
  <div class="preview markdown" v-html="rendered"></div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { renderMarkdown } from '../../../core/util/markdown'

  const props = defineProps<{
    /** Markdown 源文本 */
    content: string
  }>()

  /** 渲染后的安全 HTML */
  const rendered = computed(() => renderMarkdown(props.content || '_（空内容）_'))
</script>

<style scoped>
  .preview {
    padding: 16px;
    font-size: 13px;
    line-height: 1.7;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .markdown :deep(h1) {
    margin: 0 0 12px;
    font-size: 18px;
    font-weight: 700;
  }

  .markdown :deep(h2) {
    margin: 16px 0 8px;
    font-size: 15px;
    font-weight: 600;
  }

  .markdown :deep(h3) {
    margin: 12px 0 6px;
    font-size: 14px;
    font-weight: 600;
  }

  .markdown :deep(p) {
    margin: 0 0 8px;
  }

  .markdown :deep(ul),
  .markdown :deep(ol) {
    padding-left: 20px;
    margin: 0 0 8px;
  }

  .markdown :deep(li) {
    margin: 2px 0;
  }

  .markdown :deep(code) {
    padding: 1px 5px;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 12px;
    background: var(--set-hover-bg);
    border-radius: 4px;
  }

  .markdown :deep(pre) {
    padding: 12px;
    margin: 0 0 8px;
    overflow-x: auto;
    background: #1e2430;
    border-radius: 8px;
  }

  .markdown :deep(pre code) {
    padding: 0;
    color: #e6edf3;
    background: none;
  }

  .markdown :deep(table) {
    width: 100%;
    margin: 0 0 8px;
    border-collapse: collapse;
  }

  .markdown :deep(th),
  .markdown :deep(td) {
    padding: 6px 10px;
    text-align: left;
    border: 1px solid var(--set-border-strong);
  }

  .markdown :deep(blockquote) {
    padding-left: 12px;
    margin: 0 0 8px;
    color: var(--set-text-secondary);
    border-left: 3px solid var(--set-border-strong);
  }
</style>
