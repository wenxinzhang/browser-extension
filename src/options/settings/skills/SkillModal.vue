<!--
  轻量模态外壳（teleport 到 body，避开容器查询包含块）
  支持居中弹层（默认）或右侧抽屉（drawer）。头部标题 + 关闭；内容与底部由插槽提供。
-->
<template>
  <teleport to="body">
    <div class="modal-mask" @click.self="emit('close')">
      <div class="modal-box" :class="{ drawer }" role="dialog" aria-modal="true" :aria-label="title">
        <header class="modal-head">
          <h3 class="modal-title">{{ title }}</h3>
          <button class="close-btn" type="button" aria-label="关闭" @click="emit('close')">
            <CloseIcon :size="18" />
          </button>
        </header>
        <div class="modal-body"><slot /></div>
        <footer v-if="$slots.footer" class="modal-foot"><slot name="footer" /></footer>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted } from 'vue'
  import { CloseIcon } from '../../../sidepanel/ui/icons'
  import { useSettingsModal } from '../useSettingsModal'

  defineProps<{ title: string; drawer?: boolean }>()
  const emit = defineEmits<{ close: [] }>()

  // 本外壳 teleport 到 body、在布局根之外，其"挂载存活期"即弹层打开期
  // （父组件用 v-if 控制挂载）。挂载即计入全局模态态、卸载即移除，
  // 使布局根在任一 Skill 弹层（编辑/上传/版本/测试等）打开时施加 inert，
  // 键盘无法 Tab 到侧边栏切页——一处收口，覆盖所有经 SkillModal 的弹层。
  const { openModal, closeModal } = useSettingsModal()
  onMounted(openModal)
  onUnmounted(closeModal)
</script>

<style scoped>
  .modal-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 32%);
  }

  .modal-box {
    display: flex;
    flex-direction: column;
    width: 520px;
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 64px);
    background: var(--set-card-bg);
    border-radius: 12px;
    box-shadow: 0 12px 48px rgb(0 0 0 / 20%);
  }

  /* 抽屉：贴右侧、满高。加宽以容纳单列铺开的分组表单，实心背景盖住详情面板 */
  .modal-box.drawer {
    width: 640px;
    max-width: calc(100vw - 48px);
    max-height: 100vh;
    height: 100vh;
    margin-left: auto;
    border-radius: 0;
  }

  .modal-mask:has(.drawer) {
    justify-content: flex-end;
  }

  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .modal-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .close-btn {
    display: inline-flex;
    padding: 4px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .close-btn:hover {
    background: var(--set-hover-bg);
  }

  .modal-body {
    flex: 1;
    padding: 20px;
    overflow-y: auto;
  }

  .modal-foot {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding: 14px 20px;
    border-top: 1px solid var(--set-border);
  }
</style>
