<!--
  运行日志导出弹窗
  选择格式（CSV / JSON / JSONL）、范围（当前页 / 当前筛选 / 全部）、字段，生成并触发下载。
  导出走 runLogService.exportLogs（脱敏 + 字段裁剪），不导出未脱敏原始数据。
-->
<template>
  <teleport to="body">
    <div class="dlg-mask" @click.self="$emit('close')">
      <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <header class="dlg-head">
          <h3 id="export-title" class="dlg-title">导出日志</h3>
          <button class="close-btn" type="button" aria-label="关闭" @click="$emit('close')">
            <CloseIcon :size="18" />
          </button>
        </header>

        <div class="dlg-body">
          <!-- 格式 -->
          <section class="field">
            <label class="field-label">导出格式</label>
            <div class="seg">
              <button
                v-for="f in FORMATS"
                :key="f.key"
                class="seg-btn"
                :class="{ active: format === f.key }"
                type="button"
                @click="format = f.key"
              >
                {{ f.label }}
              </button>
            </div>
          </section>

          <!-- 范围 -->
          <section class="field">
            <label class="field-label">导出范围</label>
            <div class="seg">
              <button
                v-for="s in SCOPES"
                :key="s.key"
                class="seg-btn"
                :class="{ active: scope === s.key }"
                type="button"
                @click="scope = s.key"
              >
                {{ s.label }}
              </button>
            </div>
            <p class="field-hint">{{ scopeHint }}</p>
          </section>

          <!-- 字段 -->
          <section class="field">
            <label class="field-label">导出字段</label>
            <div class="checks">
              <label v-for="f in EXPORT_FIELDS" :key="f" class="check">
                <input v-model="selectedFields" type="checkbox" :value="f" />
                {{ FIELD_LABEL[f] }}
              </label>
            </div>
          </section>
        </div>

        <footer class="dlg-foot">
          <span class="foot-count">预计导出 {{ estimatedCount.toLocaleString() }} 条</span>
          <div class="foot-actions">
            <button class="btn-ghost" type="button" @click="$emit('close')">取消</button>
            <button class="btn-primary" type="button" :disabled="busy || selectedFields.length === 0" @click="doExport">
              {{ busy ? '导出中…' : '开始导出' }}
            </button>
          </div>
        </footer>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import {
    EXPORT_FIELDS,
    exportLogs,
    type ExportField,
    type ExportFormat,
    type ExportScope
  } from '../../../core/log/runLogService'
  import { useRunLogs } from './useRunLogs'
  import { CloseIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{
    (e: 'close'): void
    (e: 'done', filename: string): void
    (e: 'error', message: string): void
  }>()

  const { buildQuery, filtered, page, pageSize } = useRunLogs()

  /** 字段中文标签（与服务层表头一致） */
  const FIELD_LABEL: Record<ExportField, string> = {
    startedAt: '时间',
    requestId: '请求 ID',
    agentName: '智能体',
    category: '类型',
    module: '模块',
    summary: '内容摘要',
    status: '状态',
    duration: '耗时',
    errorMessage: '错误摘要'
  }

  const FORMATS: { key: ExportFormat; label: string }[] = [
    { key: 'csv', label: 'CSV' },
    { key: 'json', label: 'JSON' },
    { key: 'jsonl', label: 'JSONL' }
  ]
  const SCOPES: { key: ExportScope; label: string }[] = [
    { key: 'page', label: '当前页' },
    { key: 'filtered', label: '当前筛选' },
    { key: 'all', label: '全部命中' }
  ]

  const format = ref<ExportFormat>('csv')
  const scope = ref<ExportScope>('filtered')
  const selectedFields = ref<ExportField[]>([...EXPORT_FIELDS])
  const busy = ref(false)

  /** 预计导出条数（随范围变化） */
  const estimatedCount = computed(() => {
    if (scope.value === 'page') return Math.min(pageSize.value, Math.max(0, filtered.value.length - (page.value - 1) * pageSize.value))
    return filtered.value.length
  })

  const scopeHint = computed(() => {
    if (scope.value === 'page') return '仅导出当前页显示的日志'
    if (scope.value === 'filtered') return '导出当前筛选条件命中的全部日志'
    return '导出当前筛选命中的全部日志（忽略分页）'
  })

  /** 执行导出并触发浏览器下载 */
  async function doExport(): Promise<void> {
    busy.value = true
    try {
      const result = await exportLogs(buildQuery(), {
        format: format.value,
        scope: scope.value,
        fields: selectedFields.value,
        page: page.value,
        pageSize: pageSize.value
      })
      triggerDownload(result.content, result.mimeType, result.filename)
      emit('done', result.filename)
      emit('close')
    } catch (e) {
      // 导出失败：保持弹窗打开并向页面抛错，由页面轻提示告知用户
      emit('error', (e as Error)?.message ?? '导出失败')
    } finally {
      busy.value = false
    }
  }

  /** 以 Blob 触发下载 */
  function triggerDownload(content: string, mimeType: string, filename: string): void {
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }
</script>

<style scoped>
  .dlg-mask {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(15, 23, 42, 0.35);
  }

  .dlg {
    display: flex;
    flex-direction: column;
    width: 460px;
    max-width: 92vw;
    max-height: 86vh;
    background: var(--set-card-bg);
    border-radius: 14px;
    box-shadow: 0 16px 48px rgba(15, 23, 42, 0.2);
  }

  .dlg-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px;
    border-bottom: 1px solid var(--set-border);
  }

  .dlg-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 6px;
  }

  .close-btn:hover {
    background: var(--set-hover-bg);
  }

  .dlg-body {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 18px;
    overflow-y: auto;
  }

  .field-label {
    display: block;
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .field-hint {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .seg {
    display: inline-flex;
    gap: 6px;
  }

  .seg-btn {
    padding: 7px 16px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .seg-btn.active {
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-color: var(--set-primary);
  }

  .checks {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .dlg-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    border-top: 1px solid var(--set-border);
  }

  .foot-count {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .foot-actions {
    display: flex;
    gap: 10px;
  }

  .btn-ghost,
  .btn-primary {
    height: 36px;
    padding: 0 18px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: 1px solid var(--set-primary);
  }

  .btn-primary:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
</style>
