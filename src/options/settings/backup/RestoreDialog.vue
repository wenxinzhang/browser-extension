<!--
  从 GitHub 恢复 对话框
  拉取远端 4 个文件与本地比对，逐文件展示状态 + diff（复用 MemoryDiffViewer），
  勾选要覆盖的文件后确认；覆盖走 saveContent/createFile（建新版本、留审计、可回退）。
  teleport 到 body，bindModal 接入 inert 焦点约束。
-->
<template>
  <teleport to="body">
    <div ref="maskRef" class="dialog-mask" tabindex="-1" @click.self="onClose" @keydown.esc="onClose">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="从 GitHub 恢复">
        <div class="dialog-head">
          <h3 class="dialog-title">从 GitHub 恢复</h3>
          <button class="close-x" type="button" aria-label="关闭" :disabled="restoreApplying" @click="onClose">
            <CloseIcon :size="18" />
          </button>
        </div>

        <div class="dialog-content">
          <p v-if="restoreLoading" class="hint">正在从 GitHub 拉取文件…</p>
          <p v-else-if="restoreError" class="hint error">{{ restoreError }}</p>
          <p v-else-if="restorePlan && restorePlan.items.length === 0" class="hint">
            云端仓库里没有找到可恢复的备份文件。
          </p>

          <template v-else-if="restorePlan">
            <p class="tip">
              勾选要用云端版本覆盖本地的文件。覆盖会为该文件建立新版本（保留历史、可在记忆中心回退）。
            </p>
            <ul class="rt-list">
              <li v-for="item in restorePlan.items" :key="item.name" class="rt-item">
                <div class="rt-row">
                  <label class="rt-check">
                    <input
                      type="checkbox"
                      :checked="selected[item.name]"
                      :disabled="!!applied"
                      @change="selected[item.name] = ($event.target as HTMLInputElement).checked"
                    />
                    <span class="rt-name">{{ item.name }}</span>
                  </label>
                  <span class="rt-status" :class="{ changed: item.changed, unchanged: !item.changed }">
                    {{ statusLabel(item) }}
                  </span>
                  <button
                    v-if="item.localExists"
                    class="rt-diff-toggle"
                    type="button"
                    @click="expanded[item.name] = !expanded[item.name]"
                  >
                    {{ expanded[item.name] ? '收起 diff' : '查看 diff' }}
                  </button>
                  <span v-if="resultOf(item.name)" class="rt-result" :class="{ fail: !resultOf(item.name)?.ok }">
                    {{ resultOf(item.name)?.ok ? '已恢复' : `失败：${resultOf(item.name)?.error}` }}
                  </span>
                </div>
                <div v-if="expanded[item.name]" class="rt-diff">
                  <MemoryDiffViewer :before="item.localContent" :after="item.remoteContent" />
                </div>
              </li>
            </ul>
          </template>
        </div>

        <div class="dialog-foot">
          <button class="btn ghost" type="button" :disabled="restoreApplying" @click="onClose">
            {{ applied ? '关闭' : '取消' }}
          </button>
          <button
            v-if="!applied"
            class="btn primary"
            type="button"
            :disabled="restoreLoading || restoreApplying || selectedCount === 0"
            @click="onConfirm"
          >
            {{ restoreApplying ? '恢复中…' : `覆盖选中的 ${selectedCount} 个文件` }}
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { computed, onMounted, reactive, ref, watch } from 'vue'
  import { useBackup } from './useBackup'
  import { useSettingsModal } from '../useSettingsModal'
  import MemoryDiffViewer from '../memory/MemoryDiffViewer.vue'
  import { CloseIcon } from '../../../sidepanel/ui/icons'
  import type { RestoreApplyResult } from '../../../core/backup/cloudBackup'

  const emit = defineEmits<{ close: [] }>()

  /** 遮罩根引用（挂载时聚焦，使 esc 首次即可触发关闭） */
  const maskRef = ref<HTMLElement | null>(null)

  const {
    restorePlan,
    restoreLoading,
    restoreApplying,
    restoreError,
    loadRestorePlan,
    clearRestore,
    applyRestoreSelected
  } = useBackup()

  const { bindModal } = useSettingsModal()
  bindModal(() => true) // 组件仅在打开时被挂载，恒计入模态

  /** 勾选态（文件名 → 是否覆盖） */
  const selected = reactive<Record<string, boolean>>({})
  /** 应用后的逐文件结果（null=尚未应用） */
  const applied = ref<RestoreApplyResult[] | null>(null)
  /** 每个文件的 diff 是否展开 */
  const expanded = reactive<Record<string, boolean>>({})

  /** 已勾选数量 */
  const selectedCount = computed(() => Object.values(selected).filter(Boolean).length)

  /** 计划就绪后初始化勾选：有变化/新增默认选中，无变化默认不选 */
  watch(
    restorePlan,
    (plan) => {
      if (!plan) return
      for (const item of plan.items) selected[item.name] = item.changed
    },
    { immediate: true }
  )

  /** 文件状态标签 */
  function statusLabel(item: { localExists: boolean; changed: boolean }): string {
    if (!item.localExists) return '新增（本地无）'
    return item.changed ? '有变化' : '无变化'
  }

  /** 某文件的应用结果 */
  function resultOf(name: string): RestoreApplyResult | undefined {
    return applied.value?.find((r) => r.name === name)
  }

  /** 确认覆盖 */
  async function onConfirm(): Promise<void> {
    const names = new Set(Object.entries(selected).filter(([, v]) => v).map(([k]) => k))
    applied.value = await applyRestoreSelected(names)
  }

  /** 关闭：应用进行中禁止关闭（避免看不到逐文件结果）；否则清理恢复态后通知父级 */
  function onClose(): void {
    if (restoreApplying.value) return
    clearRestore()
    emit('close')
  }

  onMounted(() => {
    maskRef.value?.focus() // 聚焦遮罩，使 esc 首次即可关闭
    void loadRestorePlan()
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
    background: rgba(0, 0, 0, 0.4);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    width: min(640px, 92vw);
    max-height: 86vh;
    background: var(--set-card-bg);
    border-radius: 14px;
  }

  .dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 20px;
    border-bottom: 1px solid var(--set-border);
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

  .dialog-content {
    flex: 1;
    padding: 18px 20px;
    overflow-y: auto;
  }

  .dialog-foot {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding: 14px 20px;
    border-top: 1px solid var(--set-border);
  }

  .hint {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .hint.error {
    color: var(--set-danger);
  }

  .tip {
    margin: 0 0 14px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }
  .rt-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .rt-item {
    padding: 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .rt-row {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  .rt-check {
    display: inline-flex;
    flex: 1;
    gap: 8px;
    align-items: center;
    cursor: pointer;
  }

  .rt-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .rt-status {
    padding: 2px 8px;
    font-size: 11px;
    border-radius: 999px;
  }

  .rt-status.changed {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .rt-status.unchanged {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
  }

  .rt-diff-toggle {
    font-size: 12px;
    color: var(--set-primary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .rt-result {
    font-size: 12px;
    color: var(--set-success);
  }

  .rt-result.fail {
    color: var(--set-danger);
  }

  .rt-diff {
    margin-top: 10px;
  }

  .btn {
    padding: 8px 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn.ghost {
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
  }

  .btn.primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn:disabled,
  .close-x:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
</style>
