<!--
  Skills 管理分区（编排）
  顶栏(HUB/ZIP 导入) + 统计卡 + 来源页签 + 工具栏(搜索/筛选/视图切换) + 表格/卡片 + 分页。
  详情走右侧抽屉；承接各子组件事件，驱动编辑抽屉、导入/版本/测试弹层、删除确认与轻提示。
-->
<template>
  <section class="skills-page">
    <SkillsPageHeader @hub="showHub = true" @zip="showUpload = true" />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <SkillsOverview />

    <SkillTabs />

    <div class="ws-main">
      <SkillFilterBar />
      <p class="list-count">共 {{ filtered.length }} 个技能</p>
      <SkillCardGrid
        v-if="viewMode === 'card'"
        @view="onView"
        @edit="openEdit"
        @test="openTest"
        @versions="openVersions"
        @delete="onRequestDelete"
      />
      <SkillTable
        v-else
        @view="onView"
        @edit="openEdit"
        @test="openTest"
        @versions="openVersions"
        @delete="onRequestDelete"
      />
      <SkillPagination />
    </div>

    <!-- 详情抽屉（点「查看」右侧滑出） -->
    <SkillDetailDrawer
      v-if="showDetail"
      @close="showDetail = false"
      @toggle="onToggle"
      @test="openTest"
      @versions="openVersions"
      @edit="openEdit"
    />

    <!-- 编辑/新建抽屉 -->
    <SkillEditorDrawer
      v-if="showEditor"
      :skill="editorSkill"
      @close="showEditor = false"
      @saved="onSaved"
      @test="openTest"
    />
    <!-- ZIP / 文件导入 -->
    <SkillUploadDialog v-if="showUpload" @close="showUpload = false" @imported="onImported" />
    <!-- HUB 导入 -->
    <SkillHubDialog v-if="showHub" @close="showHub = false" @installed="onInstalled" />
    <!-- 版本 -->
    <SkillVersionDialog v-if="dialogSkill && showVersions" :skill="dialogSkill" @close="showVersions = false" />
    <!-- 运行测试 -->
    <SkillTestDialog
      v-if="dialogSkill && showTest"
      :skill="dialogSkill"
      @close="showTest = false"
      @done="showToast('已记录一次受控模拟运行', 'ok')"
    />

    <!-- 删除确认（页内，非原生 alert） -->
    <teleport to="body">
      <div v-if="pendingDelete" class="confirm-mask" @click.self="pendingDelete = null">
        <div class="confirm-box" role="alertdialog" aria-labelledby="cf-t">
          <h3 id="cf-t" class="confirm-title">删除「{{ pendingDelete.name }}」？</h3>
          <p class="confirm-desc">删除后该技能配置与运行日志将无法恢复。</p>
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
  import type { SkillConfig } from '../../../core/types'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { useSettingsModal } from '../useSettingsModal'
  import SkillsPageHeader from './SkillsPageHeader.vue'
  import SkillsOverview from './SkillsOverview.vue'
  import SkillTabs from './SkillTabs.vue'
  import SkillFilterBar from './SkillFilterBar.vue'
  import SkillTable from './SkillTable.vue'
  import SkillCardGrid from './SkillCardGrid.vue'
  import SkillPagination from './SkillPagination.vue'
  import SkillDetailDrawer from './SkillDetailDrawer.vue'
  import SkillEditorDrawer from './SkillEditorDrawer.vue'
  import SkillUploadDialog from './SkillUploadDialog.vue'
  import SkillHubDialog from './SkillHubDialog.vue'
  import SkillVersionDialog from './SkillVersionDialog.vue'
  import SkillTestDialog from './SkillTestDialog.vue'

  const { all, error, loaded, load, viewMode, filtered, select, setEnabled, remove } =
    useSkillsAdmin()
  const { bindModal } = useSettingsModal()

  onMounted(() => {
    if (!loaded.value) void load()
  })

  // —— 弹层/抽屉可见性与目标 ——
  const showDetail = ref(false)
  const showEditor = ref(false)
  const editorSkill = ref<SkillConfig | null>(null)
  const showUpload = ref(false)
  const showHub = ref(false)
  const showVersions = ref(false)
  const showTest = ref(false)
  /** 版本/测试弹层的目标技能 id */
  const dialogSkillId = ref<string | null>(null)
  const dialogSkill = computed<SkillConfig | null>(
    () => all.value.find((s) => s.id === dialogSkillId.value) ?? null
  )

  // —— 删除确认 ——
  const pendingDelete = ref<{ id: string; name: string } | null>(null)

  // 删除确认弹层是本页直接 teleport 到 body 的裸弹层（未走 SkillModal 外壳），
  // 在此单独接入全局模态态：打开时布局根 inert，键盘无法 Tab 到侧边栏切页。
  // 其余浮层（详情/编辑抽屉、导入/版本/测试）都经各自外壳统一计入，无需在此重复接入。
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

  /** 点「查看」：选中并打开详情抽屉 */
  function onView(id: string): void {
    select(id)
    showDetail.value = true
  }

  /** 编辑（内置技能只读，忽略） */
  function openEdit(id: string): void {
    const s = all.value.find((x) => x.id === id)
    if (!s || s.builtin) return
    select(id)
    editorSkill.value = s
    showDetail.value = false
    showEditor.value = true
  }

  /** 打开版本弹层 */
  function openVersions(id: string): void {
    dialogSkillId.value = id
    showVersions.value = true
  }

  /** 打开运行测试弹层 */
  function openTest(id: string): void {
    dialogSkillId.value = id
    showTest.value = true
  }

  /** 详情/行内启停 */
  async function onToggle(id: string, enabled: boolean): Promise<void> {
    await setEnabled(id, enabled)
    if (!error.value) showToast(enabled ? '已启用' : '已停用', 'ok')
  }

  /** 请求删除 */
  function onRequestDelete(id: string): void {
    const s = all.value.find((x) => x.id === id)
    if (!s || s.builtin) return
    pendingDelete.value = { id, name: s.name || '未命名技能' }
  }

  /** 确认删除 */
  async function confirmDelete(): Promise<void> {
    if (!pendingDelete.value) return
    const { id } = pendingDelete.value
    pendingDelete.value = null
    await remove(id)
    showToast(error.value ? '删除失败' : '已删除技能', error.value ? 'err' : 'ok')
  }

  /**
   * 编辑抽屉保存成功：抽屉经 skillService.savePackage 直接写包（未走 useSkillsAdmin），
   * 故此处显式 reload，让表格/统计/分类计数反映最新数据。
   */
  async function onSaved(name: string): Promise<void> {
    showEditor.value = false
    await load()
    showToast(`已保存「${name}」`, 'ok')
  }

  /** ZIP / 文件导入成功 */
  function onImported(name: string): void {
    showUpload.value = false
    showToast(`已导入「${name}」`, 'ok')
  }

  /** HUB 安装成功（弹层保持打开，便于连续安装） */
  function onInstalled(name: string): void {
    showToast(`已安装「${name}」`, 'ok')
  }
</script>

<style scoped>
  .skills-page {
    container-type: inline-size;
    container-name: skills-page;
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

  .ws-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .list-count {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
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


