<!--
  技能详情抽屉（右侧滑出）
  取代旧的右栏常驻详情面板：点列表「查看」后从右侧滑出。
  内嵌复用 SkillDetailPanel（自持 5 页签 + 底部动作），事件透传给页面。
  遮罩点击 / Esc / 关闭按钮均可关闭。
-->
<template>
  <teleport to="body">
    <div class="drawer-mask" @click.self="emit('close')">
      <section class="drawer" role="dialog" aria-modal="true" aria-label="技能详情">
        <header class="drawer-head">
          <h2 class="drawer-title">技能详情</h2>
          <button class="head-close" type="button" aria-label="关闭" @click="emit('close')">
            <CloseIcon :size="20" />
          </button>
        </header>
        <div class="drawer-body">
          <SkillDetailPanel
            class="embedded"
            @toggle="(id, en) => emit('toggle', id, en)"
            @test="(id) => emit('test', id)"
            @versions="(id) => emit('versions', id)"
            @edit="(id) => emit('edit', id)"
          />
        </div>
      </section>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { onMounted, onBeforeUnmount } from 'vue'
  import SkillDetailPanel from './SkillDetailPanel.vue'
  import { CloseIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{
    close: []
    toggle: [id: string, enabled: boolean]
    test: [id: string]
    versions: [id: string]
    edit: [id: string]
  }>()

  /** Esc 关闭 */
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') emit('close')
  }

  onMounted(() => document.addEventListener('keydown', onKey))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    justify-content: flex-end;
    background: rgb(0 0 0 / 32%);
  }

  .drawer {
    display: flex;
    flex-direction: column;
    width: 520px;
    max-width: 92vw;
    height: 100%;
    background: var(--set-card-bg);
    box-shadow: -12px 0 48px rgb(0 0 0 / 18%);
    animation: slide-in 0.2s ease-out;
  }

  @keyframes slide-in {
    from {
      transform: translateX(24px);
      opacity: 0;
    }

    to {
      transform: translateX(0);
      opacity: 1;
    }
  }

  .drawer-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .drawer-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .head-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .head-close:hover {
    background: var(--set-hover-bg);
  }

  .drawer-body {
    display: flex;
    flex: 1;
    min-height: 0;
    flex-direction: column;
  }

  /* 内嵌的 SkillDetailPanel 去掉自身卡片外框，铺满抽屉主体、内部自行滚动 */
  .embedded {
    flex: 1;
    min-height: 0;
  }

  .drawer-body :deep(.detail) {
    max-height: none;
    height: 100%;
    border: none;
    border-radius: 0;
  }
</style>
