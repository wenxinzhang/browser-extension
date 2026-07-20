<!--
  本地磁盘备份卡片（S5：memory.md 双通道）
  通道 A（文件系统访问 API）：选任意目录、立即写、开页自动写；仅选项页可写。
  通道 B（chrome.downloads）：后台定时写到下载目录子文件夹（可选间隔）。
-->
<template>
  <article class="lb-card">
    <div class="lb-head">
      <span class="lb-icon"><FolderIcon :size="18" /></span>
      <div class="lb-titles">
        <h2 class="lb-title">本地磁盘备份</h2>
        <p class="lb-desc">memory.md · 项目长期记忆</p>
      </div>
      <span class="lb-badge" :class="{ on: anyOn }">{{ anyOn ? '已启用' : '未启用' }}</span>
    </div>

    <div class="lb-body">
      <!-- 通道 A：文件系统访问 API（任意目录） -->
      <section class="lb-channel">
        <div class="lb-channel-head">
          <label class="lb-toggle">
            <input
              type="checkbox"
              :checked="config?.local.fsEnabled"
              :disabled="!fsSupported"
              @change="onToggleFs"
            />
            <span>写入指定目录（任意位置）</span>
          </label>
        </div>

        <p v-if="!fsSupported" class="lb-hint">当前浏览器不支持文件系统访问 API，无法使用此通道。</p>

        <template v-else-if="config?.local.fsEnabled">
          <div class="lb-dir-row">
            <span class="lb-dir">
              目录：<strong>{{ config.local.fsDirLabel || '（未选择）' }}</strong>
            </span>
            <button class="lb-ghost" type="button" @click="pickBackupDirectory">
              {{ config.local.fsDirLabel ? '重新选择' : '选择目录' }}
            </button>
            <button
              class="lb-primary"
              type="button"
              :disabled="localWriting || !config.local.fsDirLabel"
              @click="writeLocalNow"
            >
              {{ localWriting ? '写入中…' : '立即写入' }}
            </button>
          </div>
          <label class="lb-toggle sub">
            <input type="checkbox" :checked="config.local.fsAutoOnOpen" @change="onToggleAuto" />
            <span>每次打开「备份与同步」页时自动写入一次</span>
          </label>
          <p v-if="localError" class="lb-error">{{ localError }}</p>
          <p class="lb-hint">写盘仅在设置页打开时发生（浏览器安全限制），后台无法写任意目录。</p>
        </template>
      </section>
      <!-- 通道 B：chrome.downloads（后台定时） -->
      <section class="lb-channel">
        <div class="lb-channel-head">
          <label class="lb-toggle">
            <input type="checkbox" :checked="config?.local.dlEnabled" @change="onToggleDl" />
            <span>后台定时写入下载目录</span>
          </label>
        </div>

        <template v-if="config?.local.dlEnabled">
          <div class="lb-dl-grid">
            <label class="lb-field">
              <span class="lb-label">间隔</span>
              <div class="lb-interval">
                <input v-model.number="dlInterval" class="lb-input num" type="number" min="1" />
                <select v-model="dlUnit" class="lb-input">
                  <option value="hour">小时</option>
                  <option value="day">天</option>
                </select>
              </div>
            </label>
            <label class="lb-field">
              <span class="lb-label">下载目录下的子文件夹</span>
              <input v-model="dlSubdir" class="lb-input" type="text" placeholder="ag-memory-backup" />
            </label>
          </div>
          <button class="lb-ghost" type="button" @click="onSaveDl">
            {{ dlSaved ? '已保存' : '保存定时设置' }}
          </button>
          <p class="lb-hint">
            只能写到「下载」目录下的子文件夹（如 下载/{{ dlSubdir || 'ag-memory-backup' }}/memory.md），
            无法指定任意盘符路径；此通道可在浏览器后台按间隔自动运行。
          </p>
        </template>
      </section>
      <p v-if="config?.local.lastLocalAt" class="lb-hint">
        上次本地写入：{{ fmtTime(config.local.lastLocalAt) }}
      </p>
    </div>
  </article>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue'
  import { useBackup } from './useBackup'
  import { writeToDirectory } from '../../../core/backup/localBackup'
  import { FolderIcon } from '../../../sidepanel/ui/icons'

  const { config, load, fsSupported, localWriting, localError, pickBackupDirectory, writeLocalNow, updateLocal } =
    useBackup()

  /** 通道 B 本地表单（间隔 + 子目录），从配置初始化 */
  const dlInterval = ref(1)
  const dlUnit = ref<'hour' | 'day'>('day')
  const dlSubdir = ref('ag-memory-backup')

  /** 任一通道启用 */
  const anyOn = computed(() => !!(config.value?.local.fsEnabled || config.value?.local.dlEnabled))

  onMounted(async () => {
    await load()
    const lc = config.value?.local
    if (lc) {
      dlInterval.value = lc.dlIntervalValue || 1
      dlUnit.value = lc.dlIntervalUnit || 'day'
      dlSubdir.value = lc.dlSubdir || 'ag-memory-backup'
    }
    // 开页自动写一次（通道 A，best-effort，静默）：仅当启用且勾了自动写
    // lastLocalAt 由 writeToDirectory 内部落库；此处静默不强制刷新展示（下次进页面即最新）
    if (lc?.fsEnabled && lc.fsAutoOnOpen && fsSupported) {
      try {
        await writeToDirectory({ interactive: false })
      } catch {
        /* 权限失效/无目录：静默，等用户手动写时再提示 */
      }
    }
  })

  /** 格式化时间 */
  function fmtTime(ts: number): string {
    return new Date(ts).toLocaleString()
  }

  /** 通道 A 启用开关 */
  function onToggleFs(e: Event): void {
    void updateLocal({ fsEnabled: (e.target as HTMLInputElement).checked })
  }

  /** 开页自动写开关 */
  function onToggleAuto(e: Event): void {
    void updateLocal({ fsAutoOnOpen: (e.target as HTMLInputElement).checked })
  }

  /** 通道 B 启用开关 */
  function onToggleDl(e: Event): void {
    void updateLocal({ dlEnabled: (e.target as HTMLInputElement).checked })
  }

  /** 保存通道 B 间隔与子目录 */
  const dlSaved = ref(false)
  async function onSaveDl(): Promise<void> {
    await updateLocal({
      dlIntervalValue: Math.max(1, Math.floor(dlInterval.value) || 1),
      dlIntervalUnit: dlUnit.value,
      dlSubdir: dlSubdir.value.trim() || 'ag-memory-backup'
    })
    dlSaved.value = true
    setTimeout(() => (dlSaved.value = false), 1500)
  }
</script>

<style scoped>
  .lb-card {
    padding: 18px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .lb-head {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .lb-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
    border-radius: 10px;
  }

  .lb-titles {
    flex: 1;
    min-width: 0;
  }

  .lb-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .lb-desc {
    margin: 2px 0 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .lb-badge {
    flex-shrink: 0;
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 999px;
  }

  .lb-badge.on {
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-color: transparent;
  }

  .lb-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-top: 16px;
  }

  .lb-channel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .lb-toggle {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .lb-toggle.sub {
    font-weight: 400;
    color: var(--set-text-secondary);
  }

  .lb-dir-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .lb-dir {
    flex: 1;
    min-width: 120px;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .lb-dir strong {
    color: var(--set-text-primary);
  }

  .lb-dl-grid {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
  }

  .lb-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .lb-label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .lb-interval {
    display: flex;
    gap: 8px;
  }

  .lb-input {
    padding: 8px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .lb-input.num {
    width: 72px;
  }

  .lb-ghost {
    align-self: flex-start;
    padding: 8px 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .lb-ghost:hover {
    border-color: var(--set-primary);
  }

  .lb-primary {
    padding: 8px 14px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .lb-primary:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .lb-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }

  .lb-error {
    margin: 0;
    font-size: 12px;
    color: var(--set-danger);
  }
</style>
