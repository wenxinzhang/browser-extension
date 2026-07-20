<!--
  Skills 管理分区（编排）
  三栏工作区：分类面板 / 列表（统计+筛选+表格+分页）/ 详情面板。
  承接各子组件事件，驱动编辑抽屉、上传/版本/测试弹层、删除确认与轻提示。
-->
<template>
  <section class="skills-page">
    <SkillsPageHeader />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <SkillsOverview />

    <!-- 待确认剧本：成功任务自动沉淀的可复用剧本，审阅后启用为技能 -->
    <PendingPlaybookList @enabled="onPlaybookEnabled" @ignored="showToast('已忽略该剧本', 'ok')" />

    <div class="skills-workspace">
      <SkillCategoryPanel class="ws-category" />
      <div class="ws-main">
        <SkillFilterBar @create="openCreate" @upload="showUpload = true" />
        <SkillTable @edit="openEdit" @delete="onRequestDelete" />
        <SkillPagination />
      </div>
      <SkillDetailPanel
        class="ws-detail"
        @toggle="onToggle"
        @test="openTest"
        @versions="openVersions"
        @edit="openEdit"
      />
    </div>

    <!-- 编辑/新建抽屉 -->
    <SkillEditorDrawer
      v-if="showEditor"
      :skill="editorSkill"
      @close="showEditor = false"
      @saved="onSaved"
    />
    <!-- 上传 -->
    <SkillUploadDialog v-if="showUpload" @close="showUpload = false" @imported="onImported" />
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
  import SkillCategoryPanel from './SkillCategoryPanel.vue'
  import SkillFilterBar from './SkillFilterBar.vue'
  import SkillTable from './SkillTable.vue'
  import SkillPagination from './SkillPagination.vue'
  import SkillDetailPanel from './SkillDetailPanel.vue'
  import SkillEditorDrawer from './SkillEditorDrawer.vue'
  import SkillUploadDialog from './SkillUploadDialog.vue'
  import SkillVersionDialog from './SkillVersionDialog.vue'
  import SkillTestDialog from './SkillTestDialog.vue'
  import PendingPlaybookList from './PendingPlaybookList.vue'
  import { usePendingPlaybooks } from './usePendingPlaybooks'

  const { all, error, loaded, load, select, setEnabled, remove } = useSkillsAdmin()
  const { loaded: pbLoaded, load: loadPending } = usePendingPlaybooks()
  const { bindModal } = useSettingsModal()

  onMounted(() => {
    if (!loaded.value) void load()
    if (!pbLoaded.value) void loadPending()
  })

  /** 待确认剧本启用为技能后：刷新技能列表并提示 */
  async function onPlaybookEnabled(name: string): Promise<void> {
    await load()
    showToast(`已启用剧本「${name}」`, 'ok')
  }

  // —— 弹层可见性与目标 ——
  const showEditor = ref(false)
  const editorSkill = ref<SkillConfig | null>(null)
  const showUpload = ref(false)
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
  // 其余浮层（编辑抽屉/上传/版本/测试）都经 SkillModal，其挂载已在 SkillModal 内统一计入，
  // 无需在此重复接入。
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
    editorSkill.value = null
    showEditor.value = true
  }

  /** 编辑（内置技能只读，忽略） */
  function openEdit(id: string): void {
    const s = all.value.find((x) => x.id === id)
    if (!s || s.builtin) return
    select(id)
    editorSkill.value = s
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

  /** 编辑抽屉保存成功 */
  function onSaved(name: string): void {
    showEditor.value = false
    showToast(`已保存「${name}」`, 'ok')
  }

  /** 上传导入成功 */
  function onImported(name: string): void {
    showUpload.value = false
    showToast(`已导入「${name}」`, 'ok')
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

  .skills-workspace {
    display: grid;
    grid-template-columns: 200px minmax(0, 1fr) 460px;
    gap: 16px;
    align-items: start;
  }

  .ws-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  /* 侧边栏挤压视口变窄时：保持「分类 / 列表 / 详情」三栏格局不变、不下移、不回流，
     仅等比收窄两侧固定列与间距，把压缩让给可伸缩的中间列表列。 */
  @container skills-page (max-width: 1200px) {
    .skills-workspace {
      grid-template-columns: 180px minmax(0, 1fr) 380px;
      gap: 12px;
    }
  }

  @container skills-page (max-width: 960px) {
    .skills-workspace {
      grid-template-columns: 156px minmax(0, 1fr) 320px;
      gap: 10px;
    }
  }

  /* 极窄兜底：三栏再压也放不下时才降为单栏堆叠，避免中间列被挤到不可用 */
  @container skills-page (max-width: 720px) {
    .skills-workspace {
      grid-template-columns: 1fr;
    }

    .ws-category {
      display: none;
    }

    .ws-detail {
      grid-column: 1 / -1;
      max-height: none;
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
