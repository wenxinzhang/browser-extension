<!--
  运行日志分区（编排）
  标题 + 统计卡 + 筛选栏 + 两栏工作区（分类面板 / 表格 + 分页）+ 详情抽屉 + 导出弹窗。
-->
<template>
  <section class="run-log-page">
    <RunLogPageHeader />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <LogOverview />

    <LogFilterBar @export="onExport" />

    <!-- 新日志提示（用户不在第 1 页时累计） -->
    <button v-if="pendingNewCount > 0" class="new-banner" type="button" @click="refresh">
      有 {{ pendingNewCount }} 条新日志，点击刷新查看
    </button>

    <div class="log-workspace">
      <LogCategoryPanel />
      <div class="ws-main">
        <LogTable @detail="select" />
        <LogPagination />
      </div>
    </div>

    <!-- 详情抽屉 -->
    <LogDetailDrawer
      v-if="selected"
      :log="selected"
      @close="select(null)"
      @select="select"
    />

    <!-- 导出弹窗 -->
    <LogExportDialog
      v-if="showExport"
      @close="showExport = false"
      @done="onExported"
      @error="onExportError"
    />

    <!-- 轻提示 -->
    <transition name="toast-fade">
      <div v-if="toast" class="toast" :class="{ err: toastErr }">{{ toast }}</div>
    </transition>
  </section>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted } from 'vue'
  import { useRunLogs } from './useRunLogs'
  import RunLogPageHeader from './RunLogPageHeader.vue'
  import LogOverview from './LogOverview.vue'
  import LogFilterBar from './LogFilterBar.vue'
  import LogCategoryPanel from './LogCategoryPanel.vue'
  import LogTable from './LogTable.vue'
  import LogPagination from './LogPagination.vue'
  import LogDetailDrawer from './detail/LogDetailDrawer.vue'
  import LogExportDialog from './LogExportDialog.vue'
  import { ref } from 'vue'

  const { error, pendingNewCount, selected, load, refresh, dispose, select } = useRunLogs()

  /** 导出弹窗开关 */
  const showExport = ref(false)
  /** 轻提示文案 */
  const toast = ref('')
  /** 提示是否为错误态 */
  const toastErr = ref(false)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  onMounted(load)
  onUnmounted(() => {
    dispose()
    if (toastTimer) clearTimeout(toastTimer)
  })

  /** 打开导出弹窗 */
  function onExport(): void {
    showExport.value = true
  }

  /** 导出完成提示 */
  function onExported(filename: string): void {
    showToast(`已导出 ${filename}`)
  }

  /** 导出失败提示（弹窗保持打开，供重试） */
  function onExportError(message: string): void {
    showToast(message, true)
  }

  /** 显示轻提示（err=true 为错误态） */
  function showToast(msg: string, err = false): void {
    toast.value = msg
    toastErr.value = err
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = ''), 2400)
  }
</script>

<style scoped>
  .run-log-page {
    /* 注册容器：子组件按本区实际内容宽度做响应式（与 Skills/工具权限等设置页一致，
       避免用视口宽度导致断点被侧边栏+padding 偏移约 320px） */
    container-type: inline-size;
    container-name: run-log-page;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .error-bar {
    margin: 0;
    padding: 10px 14px;
    font-size: 13px;
    color: var(--set-danger);
    background: rgba(220, 38, 38, 0.08);
    border: 1px solid rgba(220, 38, 38, 0.24);
    border-radius: 8px;
  }

  .new-banner {
    padding: 8px 14px;
    font-size: 13px;
    color: var(--set-primary);
    text-align: center;
    cursor: pointer;
    background: var(--set-primary-light);
    border: 1px solid var(--set-primary);
    border-radius: 8px;
  }

  .log-workspace {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }

  /* 仅在内容区真的很窄（<640）时才堆叠：分类置顶全宽、主体在下。
     两栏（220 分类 + 弹性主区）比 Skills 三栏更省宽，断点从 860 下调到 640，
     使侧边栏+聊天面板同开、内容区约 840 时仍保持「左窄分类 + 右侧内容」而不塌成单栏。 */
  @container run-log-page (max-width: 640px) {
    .log-workspace {
      flex-direction: column;
    }

    .log-workspace :deep(.cat-panel) {
      width: 100%;
    }
  }

  .ws-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .toast {
    position: fixed;
    bottom: 28px;
    left: 50%;
    z-index: 80;
    padding: 10px 18px;
    font-size: 13px;
    color: #fff;
    background: rgba(31, 39, 51, 0.92);
    border-radius: 8px;
    transform: translateX(-50%);
  }

  .toast.err {
    background: var(--set-danger);
  }

  .toast-fade-enter-active,
  .toast-fade-leave-active {
    transition: opacity 0.2s ease;
  }

  .toast-fade-enter-from,
  .toast-fade-leave-to {
    opacity: 0;
  }
</style>
