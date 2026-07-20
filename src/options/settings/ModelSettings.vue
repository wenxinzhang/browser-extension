<!--
  模型设置主体（三栏）
  头部标题；三栏：模型列表 / 模型配置 / (能力配置 + 高级配置)；底部 取消 / 保存。
  切换或新增模型时若有未保存改动，用页内确认条拦截（不使用原生 alert）。
-->
<template>
  <!-- 弹层打开时的 inert 由布局根统一施加（见 SettingsLayout + useSettingsModal），
       覆盖侧边栏 + 主体整体，形成真正的模态焦点约束；此处不再单独设 inert。 -->
  <section class="model-settings">
    <div class="cols">
      <ModelListPanel
        class="col-list"
        @guard-switch="onGuardSwitch"
        @request-delete="onRequestDelete"
        @notify="showToast"
      />
      <ModelConfigPanel class="col-config" @notify="showToast" />
      <div class="col-side">
        <ModelCapabilityPanel />
        <ModelAdvancedPanel />
        <!-- 取消/保存放在右列底部：三栏等高拉伸后用 margin-top:auto 顶到列尾，与内容底边对齐 -->
        <ModelFooterActions class="side-footer" @test="onTest" @cancel="onCancel" @save="onSave" />
      </div>
    </div>

    <!-- 保存结果轻提示。
         teleport 到 body：本组件根 .model-settings 用了 container-type，
         会成为 fixed 后代的包含块，浮层若留在内部，fixed 定位会相对它而非视口。 -->
    <teleport to="body">
      <transition name="toast-fade">
        <div
          v-if="toast"
          class="toast"
          :class="toast.kind"
          :role="toast.kind === 'err' ? 'alert' : 'status'"
          :aria-live="toast.kind === 'err' ? 'assertive' : 'polite'"
        >
          <span class="toast-icon" aria-hidden="true">{{ toast.kind === 'ok' ? '✓' : '!' }}</span>
          <span class="toast-text">{{ toast.text }}</span>
        </div>
      </transition>
    </teleport>

    <!-- 通用确认弹层（页内，非原生 alert）：服务"放弃改动切换"与"删除模型"两类场景。
         同样 teleport 到 body 避开容器包含块。 -->
    <teleport to="body">
      <div v-if="confirm" class="confirm-mask" @click.self="cancelConfirm" @keydown.esc="cancelConfirm">
        <div
          class="confirm-box"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cf-title"
          aria-describedby="cf-desc"
        >
          <h3 id="cf-title" class="confirm-title">{{ confirm.title }}</h3>
          <p id="cf-desc" class="confirm-desc">{{ confirm.desc }}</p>
          <div class="confirm-actions">
            <!-- ref 到取消按钮：弹层打开时自动聚焦，把键盘焦点从背景移入弹层 -->
            <button ref="cancelBtn" class="btn btn-ghost" type="button" @click="cancelConfirm">
              {{ confirm.cancelText }}
            </button>
            <button class="btn btn-danger" type="button" @click="runConfirm">{{ confirm.okText }}</button>
          </div>
        </div>
      </div>
    </teleport>
  </section>
</template>

<script setup lang="ts">
  import { onMounted, nextTick, ref, watch } from 'vue'
  import type { ModelConfig } from '../../core/types'
  import { useModels } from '../../sidepanel/composables/useModels'
  import { useModelSettings } from '../../sidepanel/composables/useModelSettings'
  import ModelListPanel from './ModelListPanel.vue'
  import ModelConfigPanel from './ModelConfigPanel.vue'
  import ModelCapabilityPanel from './ModelCapabilityPanel.vue'
  import ModelAdvancedPanel from './ModelAdvancedPanel.vue'
  import ModelFooterActions from './ModelFooterActions.vue'
  import { useSettingsModal } from './useSettingsModal'

  const { loaded, load } = useModels()
  const { save, cancel, selectFirstIfNeeded, remove, testConnection } = useModelSettings()
  const { bindModal } = useSettingsModal()

  /** 轻提示（保存成功/失败） */
  const toast = ref<{ text: string; kind: 'ok' | 'err' } | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  /** 通用确认弹层的载荷；为 null 时不显示。onOk 为确认后执行的动作。 */
  interface ConfirmState {
    title: string
    desc: string
    okText: string
    cancelText: string
    onOk: () => void
  }
  const confirm = ref<ConfirmState | null>(null)

  // 把确认弹层的开合并入全局模态态：布局根据此对整个设置界面施加 inert
  bindModal(() => confirm.value !== null)

  /** 确认弹层里的"取消"按钮，用于打开时把焦点移入弹层 */
  const cancelBtn = ref<HTMLButtonElement | null>(null)

  // 弹层打开时聚焦取消按钮：把键盘焦点从背景移入弹层，配合主体 inert 形成简易焦点约束
  watch(confirm, (val) => {
    if (val) void nextTick(() => cancelBtn.value?.focus())
  })

  onMounted(async () => {
    if (!loaded.value) await load()
    selectFirstIfNeeded()
  })

  /**
   * 弹出轻提示
   * @param text 文案
   * @param kind 类型
   */
  function showToast(text: string, kind: 'ok' | 'err'): void {
    toast.value = { text, kind }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), 2400)
  }

  /** 保存当前模型 */
  async function onSave(): Promise<void> {
    const ok = await save()
    showToast(ok ? '已保存' : '请修正表单中的错误后再保存', ok ? 'ok' : 'err')
  }

  /** 取消编辑（还原草稿） */
  function onCancel(): void {
    cancel()
    showToast('已还原未保存的改动', 'ok')
  }

  /** 测试当前草稿的连通性（不落库），结果以轻提示反馈 */
  async function onTest(): Promise<void> {
    const res = await testConnection()
    showToast(res.message, res.ok ? 'ok' : 'err')
  }

  /**
   * 列表请求切换/新增：暂存动作，展示"放弃未保存改动"确认弹层
   * @param proceed 确认后要执行的切换动作
   */
  function onGuardSwitch(proceed: () => void): void {
    confirm.value = {
      title: '放弃未保存的改动？',
      desc: '当前模型有未保存的修改，切换后这些改动将丢失。',
      okText: '放弃并切换',
      cancelText: '继续编辑',
      onOk: proceed
    }
  }

  /**
   * 列表请求删除某模型：展示删除确认弹层，确认后落库删除
   * @param model 待删除模型
   */
  function onRequestDelete(model: ModelConfig): void {
    const name = model.name || '未命名模型'
    confirm.value = {
      title: `删除「${name}」？`,
      desc: '删除后该模型配置将无法恢复。',
      okText: '删除',
      cancelText: '取消',
      onOk: () => {
        void remove(model.id).then(() => showToast('已删除模型', 'ok'))
      }
    }
  }

  /** 执行确认动作并关闭弹层 */
  function runConfirm(): void {
    confirm.value?.onOk()
    confirm.value = null
  }

  /** 关闭确认弹层，不执行动作 */
  function cancelConfirm(): void {
    confirm.value = null
  }
</script>

<style scoped>
  /* 以内容区自身宽度作为响应基准（容器查询）。
     右侧智能体是 Chrome 原生 Side Panel，开合会挤压整个标签页视口，
     进而改变本内容区的真实宽度；盯容器宽度比盯 viewport 更可靠——
     无论压缩来自原生面板还是窗口本身，断点都能正确触发。 */
  .model-settings {
    container-type: inline-size;
    container-name: model-settings;
  }

  /* 三栏：列表 / 配置 / (能力+高级+底部操作)。中栏最宽，两侧固定弹性。
     stretch 让三栏等高，右列底部的操作条即可用 margin-top:auto 贴到内容尾部对齐 */
  .cols {
    display: grid;
    grid-template-columns: minmax(300px, 360px) minmax(360px, 1fr) minmax(300px, 360px);
    gap: 20px;
    align-items: stretch;
    /* 给三栏一个确定的行高下限（可用视口高：100vh 减 .settings-body 上下内边距 18+24=42）。
       没有这个下限时，行高只由「最高列」的自然内容决定；当各列内容都不高（如模型很少、
       配置字段填不满一屏）时，grid 行会缩到内容高度，左栏 stretch 后仍只有内容那么高，
       "共 N 个模型"就悬在半空、比中/右栏底部的取消/保存高出一截（见反馈截图）。
       钉住下限后三栏一律等高：左栏 .list-scroll(flex:1) 把页脚顶到列尾、右栏底部操作条
       靠 margin-top:auto 顶到列尾，两者底边与视口下沿对齐，达成"底部对齐"。 */
    min-height: calc(100vh - 42px);
  }

  /* 左栏不再单独封顶高度。三栏靠 grid align-items:stretch 等高：行高 = max(min-height 视口下限,
     最高列内容)。中栏配置表单较长、常是最高列，行高随它增长；左栏 stretch 到同一行高，
     其内部 .list-panel(flex 列) 用 .list-scroll(flex:1) 把"共 X 个模型"页脚顶到列尾，
     底边即与中/右栏对齐（修复"后两栏太靠下、与列表下边框不齐"）。
     模型很多时 .list-panel{min-height:0} + .list-scroll{overflow-y:auto} 内部滚动兜底，
     左栏不会把整行撑得比中栏更高。
     旧实现给左栏加 max-height:calc(100vh-42px) 封顶：当中栏内容超过该视口高时，行被中栏撑高
     而左栏被截在视口高，左栏底边反而高于中/右栏——正是本次要修掉的错位。 */

  .col-side {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  /* 操作条顶到右列底部，与最高列（中栏）的内容尾部对齐 */
  .side-footer {
    margin-top: auto;
  }

  /* 中等宽度（如开启智能体 Side Panel 后）：保持三栏横排，
     优先压缩两侧列（列表 / 能力+高级），让中栏配置尽量可读。
     下调各列最小宽 + 允许收缩，三栏能一直撑到容器约 760px。 */
  @container model-settings (max-width: 1180px) {
    .cols {
      grid-template-columns:
        minmax(210px, 320px)
        minmax(280px, 1fr)
        minmax(220px, 320px);
      gap: 16px;
    }
  }

  /* 窄：三栏降为两栏（列表+配置一行，能力/高级另起一行并排） */
  @container model-settings (max-width: 760px) {
    .cols {
      grid-template-columns: minmax(240px, 320px) 1fr;
      /* 两栏换行后各行按内容自然堆叠，不再强制视口高（否则整块被撑得过高留大片空白） */
      min-height: 0;
    }

    .col-side {
      flex-flow: row wrap;
      grid-column: 1 / -1;
    }

    /* 能力/高级并排，操作条单独占满整行并右对齐（不再靠 margin-top:auto） */
    .col-side > :not(.side-footer) {
      flex: 1;
    }

    .side-footer {
      flex-basis: 100%;
      margin-top: 0;
    }
  }

  /* 更窄：单栏纵向堆叠 */
  @container model-settings (max-width: 560px) {
    .cols {
      grid-template-columns: 1fr;
    }

    .col-side {
      flex-direction: column;
    }
  }

  /* toast 经 teleport 挂到 body，脱离 .settings-layout 作用域，够不到 --set-* 变量，
     故这里一律写死颜色，不用 var()，避免变量解析失败导致背景透明、白字消失。 */
  .toast {
    position: fixed;
    bottom: 28px;
    left: 50%;
    z-index: 2000;
    display: flex;
    gap: 10px;
    align-items: center;
    max-width: 420px;
    padding: 12px 18px;
    font-size: 14px;
    font-weight: 500;
    line-height: 1.4;
    color: #fff;
    transform: translateX(-50%);
    border-radius: 10px;
    box-shadow: 0 8px 28px rgb(0 0 0 / 22%);
  }

  .toast-icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    font-size: 13px;
    font-weight: 700;
    color: #fff;
    background: rgb(255 255 255 / 24%);
    border-radius: 50%;
  }

  .toast-text {
    word-break: break-word;
  }

  /* 色值与 SettingsLayout 的 --set-success/--set-danger 原值对齐（#22c55e / #f56c6c），
     保持与列表删除按钮等全局红/绿一致；此处写死仅因 teleport 后够不到作用域变量。 */
  .toast.ok {
    background: #22c55e;
  }

  .toast.err {
    background: #f56c6c;
  }

  .toast-fade-enter-active,
  .toast-fade-leave-active {
    transition:
      opacity 0.2s,
      transform 0.2s;
  }

  .toast-fade-enter-from,
  .toast-fade-leave-to {
    opacity: 0;
    transform: translate(-50%, 8px);
  }

  /* 层级高于 toast(2000)：二者同为 teleport 到 body 的兄弟，
     若确认框打开时上一条 toast 尚未消失，模态遮罩需盖在其上。 */
  .confirm-mask {
    position: fixed;
    inset: 0;
    z-index: 2100;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 32%);
  }

  /* 确认弹层同样 teleport 到 body，脱离 .settings-layout 作用域，够不到 --set-* 变量。
     全部写死颜色，避免背景/文字色解析失败（表现为透明背景、看不清文字）。 */
  .confirm-box {
    width: 360px;
    padding: 24px;
    background: #fff;
    border-radius: 12px;
    box-shadow: 0 12px 48px rgb(0 0 0 / 20%);
  }

  .confirm-title {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 600;
    color: #1f2733;
  }

  .confirm-desc {
    margin: 0 0 20px;
    font-size: 13px;
    line-height: 1.6;
    color: #6b7280;
  }

  .confirm-actions {
    display: flex;
    gap: 12px;
    justify-content: flex-end;
  }

  .btn {
    height: 38px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: #6b7280;
    background: #fff;
    border: 1px solid #dde5f0;
  }

  .btn-danger {
    color: #fff;
    background: #f56c6c;
    border: none;
  }
</style>
