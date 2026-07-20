<!--
  历史版本弹层
  列出某文件全部版本（倒序），可查看内容、与当前版本对比、恢复（二次确认）。
  teleport 到 body（不受设置布局 inert 影响）。恢复经服务层建新版本，保留历史。
-->
<template>
  <teleport to="body">
    <div
      ref="maskRef"
      class="dialog-mask"
      tabindex="-1"
      @click.self="$emit('close')"
      @keydown.esc="$emit('close')"
    >
      <div class="dialog" role="dialog" aria-modal="true" aria-label="历史版本">
        <div class="dialog-head">
          <h3 class="dialog-title">历史版本</h3>
          <button class="close-x" type="button" aria-label="关闭" @click="$emit('close')">
            <CloseIcon :size="18" />
          </button>
        </div>

        <div class="dialog-content">
          <p v-if="loading" class="hint">加载中…</p>
          <p v-else-if="versions.length === 0" class="hint">暂无历史版本</p>

          <ul v-else class="ver-list">
            <li v-for="v in versions" :key="v.id" class="ver-item" :class="{ active: viewId === v.id }">
              <div class="ver-info" @click="viewId = v.id">
                <div class="ver-top">
                  <span class="ver-num">{{ v.version }}</span>
                  <span v-if="v.version === currentVersion" class="ver-current">当前</span>
                  <span class="ver-source">{{ sourceLabel(v.source) }}</span>
                </div>
                <div class="ver-meta">
                  <span>{{ v.createdBy || '—' }}</span>
                  <span>{{ formatDateTime(v.createdAt) }}</span>
                </div>
                <p v-if="v.changeSummary" class="ver-summary">{{ v.changeSummary }}</p>
              </div>
              <div class="ver-actions">
                <button
                  v-if="v.version !== currentVersion"
                  class="restore-btn"
                  type="button"
                  @click="confirmId = v.id"
                >
                  恢复
                </button>
              </div>
            </li>
          </ul>
        </div>

        <!-- 查看/对比区 -->
        <div v-if="viewVersion" class="view-area">
          <div class="view-tabs">
            <button class="vt" :class="{ on: mode === 'view' }" type="button" @click="mode = 'view'">
              查看内容
            </button>
            <button
              class="vt"
              :class="{ on: mode === 'diff' }"
              type="button"
              :disabled="viewVersion.version === currentVersion"
              @click="mode = 'diff'"
            >
              与当前对比
            </button>
          </div>
          <MemoryContentPreview v-if="mode === 'view'" :content="viewVersion.content" />
          <MemoryDiffViewer v-else :before="viewVersion.content" :after="currentContent" />
        </div>

        <p v-if="localError" class="err-bar" role="alert">{{ localError }}</p>

        <!-- 恢复二次确认 -->
        <div v-if="confirmId" class="confirm-bar" role="alertdialog">
          <span>确认恢复到该版本？将以其内容创建一个新版本（历史保留）。</span>
          <div class="confirm-actions">
            <button class="c-cancel" type="button" @click="confirmId = null">取消</button>
            <button class="c-ok" type="button" @click="onRestore">确认恢复</button>
          </div>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, computed, onMounted } from 'vue'
  import type { MemoryVersion, MemoryVersionSource } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { useMemoryCenter } from './useMemoryCenter'
  import MemoryContentPreview from './MemoryContentPreview.vue'
  import MemoryDiffViewer from './MemoryDiffViewer.vue'
  import { CloseIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 目标文件 ID */
    fileId: string
  }>()

  const emit = defineEmits<{
    (e: 'close'): void
  }>()

  const { getVersions, restoreVersion, selected, error } = useMemoryCenter()

  /** 遮罩元素引用（打开后聚焦，使 Esc 立即可用） */
  const maskRef = ref<HTMLElement | null>(null)
  /** 版本列表 */
  const versions = ref<MemoryVersion[]>([])
  /** 加载中 */
  const loading = ref(false)
  /** 就地错误（恢复失败时展示，弹层遮住页头 error 条） */
  const localError = ref<string | null>(null)
  /** 当前查看的版本 ID */
  const viewId = ref<string | null>(null)
  /** 查看模式：内容 / 对比 */
  const mode = ref<'view' | 'diff'>('view')
  /** 待确认恢复的版本 ID */
  const confirmId = ref<string | null>(null)

  /** 当前文件的版本号（用于标注「当前」） */
  const currentVersion = computed(() => selected.value?.currentVersion ?? '')
  /** 当前文件内容（用于 diff 的 after） */
  const currentContent = computed(() => selected.value?.content ?? '')
  /** 正在查看的版本对象 */
  const viewVersion = computed(() => versions.value.find((v) => v.id === viewId.value) ?? null)

  /** 版本来源中文标签 */
  function sourceLabel(s: MemoryVersionSource): string {
    return { manual: '人工编辑', suggestion: '模型建议', seed: '初始', restore: '版本恢复' }[s] ?? s
  }

  /** 加载版本列表 */
  async function load(): Promise<void> {
    loading.value = true
    try {
      versions.value = await getVersions(props.fileId)
    } catch {
      versions.value = []
    } finally {
      loading.value = false
    }
  }

  /** 确认恢复：仅成功才关闭弹层；失败就地展示错误（弹层遮住页头 error 条） */
  async function onRestore(): Promise<void> {
    if (!confirmId.value) return
    const ok = await restoreVersion(props.fileId, confirmId.value)
    confirmId.value = null
    if (ok) {
      emit('close')
    } else {
      localError.value = error.value ?? '恢复失败，请重试。'
    }
  }

  onMounted(() => {
    void load()
    maskRef.value?.focus()
  })
</script>

<style scoped>
  .dialog-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgb(0 0 0 / 40%);
  }

  .dialog-mask:focus {
    outline: none;
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 720px;
    max-width: 100%;
    max-height: 90vh;
    padding: 24px;
    overflow-y: auto;
    background: var(--set-card-bg);
    border-radius: 14px;
  }

  .dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .dialog-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .close-x {
    display: inline-flex;
    padding: 4px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .close-x:hover {
    color: var(--set-text-primary);
  }

  .hint {
    padding: 30px 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .ver-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 240px;
    padding: 0;
    margin: 0;
    overflow-y: auto;
    list-style: none;
  }

  .ver-item {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .ver-item.active {
    border-color: var(--set-primary);
  }

  .ver-info {
    flex: 1;
    min-width: 0;
    cursor: pointer;
  }

  .ver-top {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .ver-num {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .ver-current {
    padding: 1px 6px;
    font-size: 11px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 4px;
  }

  .ver-source {
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .ver-meta {
    display: flex;
    gap: 12px;
    margin-top: 3px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .ver-summary {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .restore-btn {
    flex-shrink: 0;
    padding: 5px 12px;
    font-size: 12px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-primary-light);
    border: none;
    border-radius: 7px;
  }

  .restore-btn:hover {
    color: #fff;
    background: var(--set-primary);
  }

  .view-tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 8px;
  }

  .vt {
    padding: 6px 12px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .vt.on {
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .vt:disabled {
    color: var(--set-text-placeholder);
    cursor: not-allowed;
  }

  .err-bar {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }

  .confirm-bar {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: #fef9e7;
    border: 1px solid #faecc4;
    border-radius: 8px;
  }

  .confirm-actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
  }

  .c-cancel {
    padding: 5px 12px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .c-ok {
    padding: 5px 14px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--set-danger);
    border: none;
    border-radius: 7px;
  }
</style>
