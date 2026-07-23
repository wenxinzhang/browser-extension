<!--
  技能文件编辑器（抽屉右栏）
  面包屑（code / 路径 · 已修改 · 大小）+ 编辑/预览分段 + 复制/更多；
  编辑=textarea；预览：.md 走 renderMarkdown（安全），其它文件按原文代码块展示。
-->
<template>
  <div class="file-editor">
    <div class="fe-bar">
      <div class="fe-crumb">
        <span class="crumb-code">{{ codeLabel }}</span>
        <span class="crumb-sep">/</span>
        <span class="crumb-path">{{ path }}</span>
        <span v-if="dirty" class="crumb-dot">●</span>
        <span v-if="dirty" class="crumb-modified">已修改</span>
        <span class="crumb-size">{{ sizeLabel }}</span>
      </div>

      <div class="fe-actions">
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

        <button class="icon-btn" type="button" :title="copied ? '已复制' : '复制内容'" @click="copy">
          <CheckIcon v-if="copied" :size="15" />
          <CopyIcon v-else :size="15" />
          复制
        </button>

        <details ref="menuEl" class="more" name="fe-more">
          <summary class="icon-btn more-btn" aria-label="更多操作"><MoreIcon :size="15" />更多</summary>
          <div class="more-menu">
            <button type="button" @click="pick('rename')" :disabled="isSkillMd">重命名</button>
            <button type="button" class="danger" @click="pick('delete')" :disabled="isSkillMd">
              删除文件
            </button>
          </div>
        </details>
      </div>
    </div>

    <div class="fe-body">
      <textarea
        v-show="mode === 'edit'"
        :value="content"
        class="fe-input"
        spellcheck="false"
        :aria-label="`编辑 ${path}`"
        placeholder="输入文件内容…"
        @input="onInput"
      ></textarea>
      <div v-show="mode === 'preview'" class="fe-preview">
        <div v-if="isMarkdown" class="markdown" v-html="rendered"></div>
        <pre v-else class="code-preview"><code>{{ content || '（空文件）' }}</code></pre>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue'
  import { renderMarkdown } from '../../../core/util/markdown'
  import { CopyIcon, CheckIcon, MoreIcon } from '../../../sidepanel/ui/icons'
  import { useDismissDetails } from '../composables/useDismissDetails'

  const props = defineProps<{
    /** 面包屑前缀（技能 code） */
    codeLabel: string
    /** 当前文件路径 */
    path: string
    /** 当前文件内容 */
    content: string
    /** 本文件是否有未保存改动 */
    dirty?: boolean
  }>()

  const emit = defineEmits<{
    'update:content': [content: string]
    rename: [path: string]
    delete: [path: string]
  }>()

  /** 视图模式：编辑 / 预览（切换文件时回到编辑） */
  const mode = ref<'edit' | 'preview'>('edit')
  watch(
    () => props.path,
    () => (mode.value = 'edit')
  )

  const isMarkdown = computed(() => /\.md$/i.test(props.path))
  const isSkillMd = computed(() => props.path.toLowerCase() === 'skill.md')

  /**
   * 预览源：
   * - .md 有正文：剥离开头 front-matter（--- 包裹块）只渲染正文，避免把 YAML 当正文渲染成
   *   <hr>+文本噪声（与设计图一致：呈现干净的正文文档）。
   * - .md 纯 front-matter（无正文，如仅元数据的 SKILL.md）：把 front-matter 以 yaml 代码块呈现，
   *   避免"编辑有内容、预览空白"的困惑。
   * - 非 .md：原样渲染。
   */
  const previewSource = computed(() => {
    if (!isMarkdown.value) return props.content.trim() || '_（空内容）_'
    const m = props.content.match(/^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
    if (!m) return props.content.trim() || '_（空内容）_'
    const body = props.content.slice(m[0].length).trim()
    if (body) return body
    // 无正文：以代码块展示元数据，预览不空白
    return '```yaml\n' + m[1] + '\n```'
  })
  const rendered = computed(() => renderMarkdown(previewSource.value))

  /** 文件大小（UTF-8 字节，KB 保留一位小数） */
  const sizeLabel = computed(() => {
    const bytes = new TextEncoder().encode(props.content).length
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
  })

  function onInput(e: Event): void {
    emit('update:content', (e.target as HTMLTextAreaElement).value)
  }

  // —— 复制内容 ——
  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(props.content)
      copied.value = true
      if (copyTimer) clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied.value = false), 1500)
    } catch {
      // 剪贴板不可用时静默失败
    }
  }

  // —— 更多菜单 ——
  const menuEl = ref<HTMLDetailsElement | null>(null)
  useDismissDetails(menuEl)
  function pick(action: 'rename' | 'delete'): void {
    if (menuEl.value) menuEl.value.open = false
    if (action === 'rename') emit('rename', props.path)
    else emit('delete', props.path)
  }

  onBeforeUnmount(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })
</script>

<style scoped>
  .file-editor {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }

  .fe-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 12px;
  }

  .fe-crumb {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .crumb-code {
    color: var(--set-text-placeholder);
  }

  .crumb-path {
    overflow: hidden;
    font-weight: 600;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .crumb-dot {
    font-size: 10px;
    color: var(--set-primary);
  }

  .crumb-modified {
    font-size: 12px;
    color: var(--set-primary);
  }

  .crumb-size {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .fe-actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  .mode-switch {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .mode-btn {
    padding: 4px 12px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .mode-btn.active {
    color: var(--set-primary);
    background: var(--set-card-bg);
    box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  }

  .icon-btn {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    height: 30px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    list-style: none;
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .icon-btn:hover {
    color: var(--set-text-primary);
    border-color: var(--set-primary);
  }

  .more {
    position: relative;
  }

  .more-btn::-webkit-details-marker {
    display: none;
  }

  .more-menu {
    position: absolute;
    right: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 120px;
    padding: 4px;
    margin-top: 4px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 12%);
  }

  .more-menu button {
    padding: 7px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .more-menu button:hover:not(:disabled) {
    background: var(--set-hover-bg);
  }

  .more-menu button:disabled {
    color: var(--set-text-placeholder);
    cursor: not-allowed;
  }

  .more-menu button.danger:not(:disabled) {
    color: var(--set-danger);
  }

  .fe-body {
    flex: 1;
    min-height: 0;
  }

  .fe-input {
    width: 100%;
    height: 100%;
    min-height: 320px;
    padding: 12px;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-primary);
    resize: none;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .fe-input:focus {
    background: var(--set-card-bg);
    border-color: var(--set-primary);
    outline: none;
  }

  .fe-preview {
    height: 100%;
    min-height: 320px;
    padding: 16px;
    overflow-y: auto;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
  }

  .code-preview {
    margin: 0;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-primary);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .markdown {
    font-size: 13px;
    line-height: 1.7;
    color: var(--set-text-primary);
  }

  .markdown :deep(h1) {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 700;
  }

  .markdown :deep(h2) {
    margin: 18px 0 8px;
    font-size: 15px;
    font-weight: 600;
  }

  .markdown :deep(ul),
  .markdown :deep(ol) {
    padding-left: 20px;
    margin: 0 0 8px;
  }

  .markdown :deep(table) {
    width: 100%;
    margin: 8px 0;
    border-collapse: collapse;
  }

  .markdown :deep(th),
  .markdown :deep(td) {
    padding: 6px 10px;
    font-size: 12px;
    text-align: left;
    border: 1px solid var(--set-border);
  }

  .markdown :deep(code) {
    padding: 1px 5px;
    font-size: 12px;
    background: var(--set-hover-bg);
    border-radius: 4px;
  }

  .markdown :deep(pre) {
    padding: 12px;
    overflow-x: auto;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .markdown :deep(pre code) {
    padding: 0;
    background: none;
  }
</style>
