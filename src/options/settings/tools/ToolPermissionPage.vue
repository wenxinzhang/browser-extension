<!--
  工具权限管理分区（编排）
  两栏工作区：分类面板 / 列表（筛选+表格+分页）。行内「配置」走编辑抽屉，「测试/日志」走弹层。
  承接各子组件事件，驱动编辑抽屉、测试/日志弹层、删除确认（含依赖检查）与轻提示。
-->
<template>
  <section class="tools-page">
    <ToolsPageHeader />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <ToolOverview />

    <div class="tools-workspace">
      <ToolCategoryPanel class="ws-category" />
      <div class="ws-main">
        <ToolFilterBar @create="openCreate" />
        <ToolTable @edit="openEdit" @delete="onRequestDelete" @test="openTest" @logs="openLogs" />
        <ToolPagination />
      </div>
    </div>

    <!-- 编辑/新建抽屉 -->
    <ToolEditorDrawer
      v-if="showEditor"
      :tool="editorTool"
      @close="showEditor = false"
      @saved="onSaved"
    />
    <!-- 运行测试 -->
    <ToolTestPanel
      v-if="dialogTool && showTest"
      :tool="dialogTool"
      @close="showTest = false"
      @done="showToast('已记录一次受控模拟运行', 'ok')"
    />
    <!-- 查看日志 -->
    <ToolLogPanel v-if="dialogTool && showLogs" :tool="dialogTool" @close="showLogs = false" />
    <!-- 依赖影响确认（删除前有技能引用时） -->
    <ToolDependencyDialog
      v-if="pendingDelete && pendingDelete.deps.length > 0"
      :tool="pendingDelete.tool"
      :deps="pendingDelete.deps"
      @close="pendingDelete = null"
      @confirm="confirmDelete"
    />
    <!-- 删除确认（无依赖时，页内非原生 alert） -->
    <teleport to="body">
      <div
        v-if="pendingDelete && pendingDelete.deps.length === 0"
        class="confirm-mask"
        @click.self="pendingDelete = null"
      >
        <div class="confirm-box" role="alertdialog" aria-labelledby="cf-t">
          <h3 id="cf-t" class="confirm-title">删除「{{ pendingDelete.tool.name }}」？</h3>
          <p class="confirm-desc">删除后该工具配置与运行日志将无法恢复。</p>
          <div class="confirm-actions">
            <button class="btn-ghost" type="button" @click="pendingDelete = null">取消</button>
            <button class="btn-danger" type="button" @click="confirmDelete">删除</button>
          </div>
        </div>
      </div>
    </teleport>

    <!-- 轻提示 -->
    <teleport to="body">
      <transition name="toast-fade">
        <div v-if="toast" class="toast" :class="toast.kind" role="status">{{ toast.text }}</div>
      </transition>
    </teleport>
  </section>
</template>

<script setup lang="ts">
  import { ref, computed, onMounted } from 'vue'
  import type { ToolConfig } from '../../../core/types'
  import { useToolsAdmin } from './useToolsAdmin'
  import { useSettingsModal } from '../useSettingsModal'
  import ToolsPageHeader from './ToolsPageHeader.vue'
  import ToolOverview from './ToolOverview.vue'
  import ToolCategoryPanel from './ToolCategoryPanel.vue'
  import ToolFilterBar from './ToolFilterBar.vue'
  import ToolTable from './ToolTable.vue'
  import ToolPagination from './ToolPagination.vue'
  import ToolEditorDrawer from './ToolEditorDrawer.vue'
  import ToolTestPanel from './ToolTestPanel.vue'
  import ToolLogPanel from './ToolLogPanel.vue'
  import ToolDependencyDialog from './ToolDependencyDialog.vue'

  const { all, error, loaded, load, select, remove, getDependencies } = useToolsAdmin()
  const { bindModal } = useSettingsModal()

  onMounted(() => {
    if (!loaded.value) void load()
  })

  // —— 弹层可见性与目标 ——
  const showEditor = ref(false)
  const editorTool = ref<ToolConfig | null>(null)
  const showTest = ref(false)
  const showLogs = ref(false)
  /** 测试/日志弹层的目标工具 id */
  const dialogToolId = ref<string | null>(null)
  const dialogTool = computed<ToolConfig | null>(
    () => all.value.find((t) => t.id === dialogToolId.value) ?? null
  )

  // —— 删除确认（含依赖影响） ——
  const pendingDelete = ref<{ tool: ToolConfig; deps: { skillId: string; skillName: string }[] } | null>(
    null
  )

  // 普通删除确认是本页直接 teleport 到 body 的裸弹层（未走 ToolModal 外壳），
  // 在此单独接入全局模态态：打开时布局根 inert，键盘无法 Tab 到侧边栏切页。
  // 其余浮层（编辑抽屉/测试/日志/依赖）经 ToolModal 的已在其内统一计入。
  bindModal(() => pendingDelete.value !== null)

  // —— 轻提示 ——
  const toast = ref<{ text: string; kind: 'ok' | 'err' } | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  /** 弹出轻提示 */
  function showToast(text: string, kind: 'ok' | 'err'): void {
    toast.value = { text, kind }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), 2400)
  }

  /** 新建 */
  function openCreate(): void {
    editorTool.value = null
    showEditor.value = true
  }

  /** 编辑（内置工具关键字段只读，抽屉内处理，此处正常打开） */
  function openEdit(id: string): void {
    const t = all.value.find((x) => x.id === id)
    if (!t) return
    select(id)
    editorTool.value = t
    showEditor.value = true
  }

  /** 打开运行测试弹层 */
  function openTest(id: string): void {
    dialogToolId.value = id
    showTest.value = true
  }

  /** 打开日志弹层 */
  function openLogs(id: string): void {
    dialogToolId.value = id
    showLogs.value = true
  }

  /** 请求删除：先查依赖，有则开依赖影响弹层，无则开普通删除确认（内置工具不可删） */
  async function onRequestDelete(id: string): Promise<void> {
    const t = all.value.find((x) => x.id === id)
    if (!t || t.builtin) return
    const deps = await getDependencies(id)
    pendingDelete.value = { tool: t, deps }
  }

  /** 确认删除 */
  async function confirmDelete(): Promise<void> {
    if (!pendingDelete.value) return
    const { tool } = pendingDelete.value
    pendingDelete.value = null
    await remove(tool.id)
    showToast(error.value ? '删除失败' : '已删除工具', error.value ? 'err' : 'ok')
  }

  /** 编辑抽屉保存成功 */
  function onSaved(name: string): void {
    showEditor.value = false
    showToast(`已保存「${name}」`, 'ok')
  }
</script>

<style scoped>
  .tools-page {
    container-type: inline-size;
    container-name: tools-page;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .error-bar {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }

  .tools-workspace {
    display: grid;
    grid-template-columns: 200px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .ws-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  /* 仅在内容区真的很窄（<640）时才收起分类、列表整宽。
     与日志/安全两页对齐：两栏（200 分类 + 弹性主区）断点从 860 下调到 640，
     使侧边栏+聊天面板同开、内容区约 840 时仍保持「左窄分类 + 右侧内容」。 */
  @container tools-page (max-width: 640px) {
    .tools-workspace {
      grid-template-columns: 1fr;
    }

    .ws-category {
      display: none;
    }
  }

  .confirm-mask {
    position: fixed;
    inset: 0;
    z-index: 1001;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 32%);
  }

  .confirm-box {
    width: 360px;
    padding: 24px;
    background: var(--set-card-bg);
    border-radius: 12px;
    box-shadow: 0 12px 48px rgb(0 0 0 / 20%);
  }

  .confirm-title {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .confirm-desc {
    margin: 0 0 20px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-secondary);
  }

  .confirm-actions {
    display: flex;
    gap: 12px;
    justify-content: flex-end;
  }

  .btn-ghost,
  .btn-danger {
    height: 38px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-danger {
    color: #fff;
    background: var(--set-danger);
    border: none;
  }

  .toast {
    position: fixed;
    bottom: 24px;
    left: 50%;
    z-index: 1002;
    padding: 10px 20px;
    font-size: 14px;
    color: #fff;
    transform: translateX(-50%);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 16%);
  }

  .toast.ok {
    background: var(--set-success);
  }

  .toast.err {
    background: var(--set-danger);
  }

  .toast-fade-enter-active,
  .toast-fade-leave-active {
    transition: opacity 0.2s, transform 0.2s;
  }

  .toast-fade-enter-from,
  .toast-fade-leave-to {
    opacity: 0;
    transform: translate(-50%, 8px);
  }
</style>

