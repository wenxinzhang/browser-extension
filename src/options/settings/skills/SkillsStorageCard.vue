<!--
  Skills 本地存储卡片（基础设置）
  选择本地磁盘目录作为技能文件包的事实源；IndexedDB 镜像保证运行时随时可读。
  支持：选目录 / 重选 / 立即同步（磁盘→镜像 + 补写待同步）/ 授权失效重连提示。
-->
<template>
  <article class="ss-card">
    <div class="ss-head">
      <span class="ss-icon"><FolderIcon :size="18" /></span>
      <div class="ss-titles">
        <h2 class="ss-title">Skills 本地存储</h2>
        <p class="ss-desc">技能文件包存到本地磁盘目录，可手动编辑与版本管理</p>
      </div>
      <span class="ss-badge" :class="stateClass">{{ stateLabel }}</span>
    </div>

    <div class="ss-body">
      <p v-if="!supported" class="ss-hint">当前浏览器不支持文件系统访问 API，技能将仅存于本地数据库（无法落盘）。</p>

      <template v-else>
        <div class="ss-dir-row">
          <span class="ss-dir">目录：<strong>{{ dirLabel || '（未选择）' }}</strong></span>
          <button class="ss-ghost" type="button" :disabled="busy" @click="pickDir">
            {{ dirLabel ? '重新选择' : '选择目录' }}
          </button>
          <button class="ss-primary" type="button" :disabled="busy || !dirLabel" @click="syncNow">
            {{ busy ? '同步中…' : '立即同步' }}
          </button>
        </div>

        <p v-if="state === 'prompt' && dirLabel" class="ss-warn">
          目录授权已失效（重开浏览器后需重新授权）。点「立即同步」重新授权并同步。
        </p>
        <p v-if="pending" class="ss-warn">有未落盘的改动，授权目录后将自动补写。</p>
        <p v-if="msg" class="ss-ok">{{ msg }}</p>
        <p v-if="err" class="ss-error">{{ err }}</p>
        <p class="ss-hint">磁盘为事实源；写盘只在设置页打开时发生（浏览器安全限制），后台读本地数据库副本。</p>
      </template>
    </div>
  </article>
</template>

<script setup lang="ts">
  import { ref, computed, onMounted } from 'vue'
  import { FolderIcon } from '../../../sidepanel/ui/icons'
  import {
    isFsAccessSupported,
    pickSkillsDirectory,
    getSkillsDirLabel,
    getSkillsDirState,
    type SkillsDirState
  } from '../../../core/skills/skillDisk'
  import { syncFromDisk, flushPending, hasPendingSync } from '../../../core/skills/skillSync'

  const emit = defineEmits<{ changed: [] }>()

  const supported = isFsAccessSupported()
  const dirLabel = ref<string | null>(null)
  const state = ref<SkillsDirState>('unset')
  const pending = ref(false)
  const busy = ref(false)
  const msg = ref<string | null>(null)
  const err = ref<string | null>(null)

  const stateLabel = computed(() => {
    if (!dirLabel.value) return '未启用'
    if (state.value === 'granted') return '已启用'
    if (state.value === 'prompt') return '需重连'
    return '已停用'
  })
  const stateClass = computed(() => ({
    on: state.value === 'granted' && !!dirLabel.value,
    warn: state.value === 'prompt' && !!dirLabel.value
  }))

  /** 刷新目录名/授权/待同步状态 */
  async function refresh(): Promise<void> {
    dirLabel.value = await getSkillsDirLabel()
    state.value = await getSkillsDirState()
    pending.value = await hasPendingSync()
  }

  onMounted(refresh)

  /** 选择/重选目录（用户手势），随后立即做一次磁盘→镜像同步 */
  async function pickDir(): Promise<void> {
    err.value = null
    msg.value = null
    busy.value = true
    try {
      const name = await pickSkillsDirectory()
      if (name) {
        await refresh()
        await doSync()
      }
    } catch (e) {
      err.value = (e as Error)?.message ?? '选择目录失败'
    } finally {
      busy.value = false
    }
  }

  /** 立即同步：磁盘→镜像刷新 + 补写待同步队列 */
  async function syncNow(): Promise<void> {
    err.value = null
    msg.value = null
    busy.value = true
    try {
      await doSync()
    } catch (e) {
      err.value = (e as Error)?.message ?? '同步失败'
    } finally {
      busy.value = false
    }
  }

  /** 执行同步（交互式，允许弹窗申请授权） */
  async function doSync(): Promise<void> {
    const scanned = await syncFromDisk(true)
    const flushed = await flushPending(true)
    await refresh()
    if (scanned < 0) {
      err.value = '目录不可用或未授权'
      return
    }
    msg.value = `已同步：从磁盘读取 ${scanned} 个技能，补写 ${flushed.written} 个、清理 ${flushed.deleted} 个`
    // 仅在确有变更时通知上层刷新，避免无谓重渲染
    if (scanned + flushed.written + flushed.deleted > 0) emit('changed')
  }
</script>

<style scoped>
  .ss-card {
    max-width: 640px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .ss-head {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 16px 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .ss-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 8px;
  }

  .ss-titles {
    flex: 1;
    min-width: 0;
  }

  .ss-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .ss-desc {
    margin: 2px 0 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .ss-badge {
    flex-shrink: 0;
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 999px;
  }

  .ss-badge.on {
    color: #fff;
    background: var(--set-success);
  }

  .ss-badge.warn {
    color: #fff;
    background: #f59e0b;
  }

  .ss-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px 20px;
  }

  .ss-dir-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .ss-dir {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .ss-dir strong {
    color: var(--set-text-primary);
    word-break: break-all;
  }

  .ss-ghost,
  .ss-primary {
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .ss-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .ss-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .ss-ghost:disabled,
  .ss-primary:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .ss-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }

  .ss-warn {
    margin: 0;
    font-size: 12px;
    color: #b45309;
  }

  .ss-ok {
    margin: 0;
    font-size: 12px;
    color: var(--set-success);
  }

  .ss-error {
    margin: 0;
    font-size: 12px;
    color: var(--set-danger);
  }
</style>
