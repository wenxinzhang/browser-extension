<!--
  记忆 Markdown 编辑器
  顶部「编辑 / 预览」分段切换，一次只显示一栏；编辑为 textarea，预览为 renderMarkdown（安全）。
  自动保存：内容有改动时，在退出编辑态或切换文件（组件卸载）时静默保存并创建新版本；
  无手动保存/取消按钮。服务层做密钥/大小校验，失败经页头 error 展示。
-->
<template>
  <div class="editor">
    <div class="editor-toolbar">
      <div class="mode-switch" role="tablist" aria-label="编辑/预览切换">
        <button
          class="mode-btn"
          :class="{ active: mode === 'edit' }"
          type="button"
          role="tab"
          :aria-selected="mode === 'edit'"
          @click="mode = 'edit'"
        >
          编辑
        </button>
        <button
          class="mode-btn"
          :class="{ active: mode === 'preview' }"
          type="button"
          role="tab"
          :aria-selected="mode === 'preview'"
          @click="mode = 'preview'"
        >
          预览
        </button>
      </div>
      <span class="char-count" :class="{ over: draft.length > MAX_CHARS }">
        {{ draft.length }} / {{ MAX_CHARS }} 字符
      </span>
      <span class="autosave-hint">改动将自动保存</span>
    </div>

    <div class="editor-body">
      <textarea
        v-show="mode === 'edit'"
        v-model="draft"
        class="editor-input"
        spellcheck="false"
        aria-label="Markdown 编辑器"
        placeholder="输入 Markdown 内容…"
      ></textarea>
      <div v-show="mode === 'preview'" class="editor-preview markdown" v-html="rendered"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, onBeforeUnmount } from 'vue'
  import type { MemoryFile } from '../../../core/types'
  import { renderMarkdown } from '../../../core/util/markdown'

  const props = defineProps<{
    /** 编辑中的文件 */
    file: MemoryFile
  }>()

  const emit = defineEmits<{
    (e: 'save', fileId: string, content: string): void
  }>()

  /** 内容字符上限（与服务层 MAX_CONTENT_CHARS 保持一致，前端先行提示） */
  const MAX_CHARS = 50_000

  /**
   * 挂载时捕获当前文件 id 与基线内容。
   * 卸载保存时必须用这份快照，而非全局 selected——切换文件会先改 selectedId，
   * 若那时才读全局会把旧内容写到新文件上。每个文件对应一个编辑器实例（父层 :key）。
   */
  const fileId = props.file.id
  const baseline = props.file.content

  /** 视图模式：编辑 / 预览（默认停在编辑） */
  const mode = ref<'edit' | 'preview'>('edit')

  /** 编辑草稿（初始化为当前内容） */
  const draft = ref(props.file.content)

  /** 实时预览 HTML */
  const rendered = computed(() => renderMarkdown(draft.value || '_（空内容）_'))

  /**
   * 自动保存：内容确有改动才写入（变更说明用服务层默认「编辑内容」）。
   * 不在此处拦截超上限——照常 emit，由服务层 assertContentSafe 抛错并经页头 error 条呈现，
   * 避免离开编辑态后静默丢弃改动、用户毫无反馈。字数统计标红仅作编辑时的先行提示。
   */
  function flush(): void {
    if (draft.value === baseline) return
    emit('save', fileId, draft.value)
  }

  // 退出编辑态或切换文件都会卸载本组件，统一在此静默保存
  onBeforeUnmount(flush)
</script>

<style scoped>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .editor-toolbar {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  /* 编辑/预览分段切换 */
  .mode-switch {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    padding: 2px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .mode-btn {
    padding: 5px 14px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .mode-btn:hover {
    color: var(--set-text-primary);
  }

  .mode-btn.active {
    color: var(--set-primary);
    background: var(--set-card-bg);
    box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  }

  .char-count {
    flex-shrink: 0;
    margin-left: auto;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .char-count.over {
    font-weight: 600;
    color: var(--set-danger);
  }

  .autosave-hint {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .editor-body {
    min-height: 320px;
  }

  .editor-input {
    width: 100%;
    min-height: 320px;
    padding: 12px;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-primary);
    resize: vertical;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .editor-input:focus {
    background: var(--set-card-bg);
    border-color: var(--set-primary);
    outline: none;
  }

  .editor-preview {
    min-height: 320px;
    max-height: 480px;
    padding: 12px 16px;
    overflow-y: auto;
    font-size: 13px;
    line-height: 1.7;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  /* Markdown 预览排版（与内容预览一致的关键项） */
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

  .markdown :deep(ul),
  .markdown :deep(ol) {
    padding-left: 20px;
    margin: 0 0 8px;
  }

  .markdown :deep(code) {
    padding: 1px 5px;
    font-size: 12px;
    background: var(--set-hover-bg);
    border-radius: 4px;
  }
</style>
