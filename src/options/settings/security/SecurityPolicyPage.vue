<!--
  安全策略分区（编排）
  标题 + 统计卡 + 两栏工作区（分类面板 / 工具栏 + 表格 + 分页）+ 编辑抽屉。
  新建/编辑经编辑抽屉（八页签），复制/删除经服务层；删除弹原生确认，内置策略禁删。
-->
<template>
  <section class="security-page">
    <SecurityPageHeader />

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <SecurityOverview />

    <div class="policy-workspace">
      <PolicyCategoryPanel />
      <div class="ws-main">
        <PolicyToolbar @create="onCreate" />
        <PolicyTable @edit="onEdit" @copy="onCopy" @remove="onRemove" />
        <PolicyPagination />
      </div>
    </div>

    <!-- 编辑抽屉 -->
    <PolicyEditorDrawer
      v-if="editorOpen"
      :policy="editing"
      @close="editorOpen = false"
      @saved="onSaved"
    />

    <!-- 轻提示 -->
    <transition name="toast-fade">
      <div v-if="toast" class="toast" :class="{ err: toastErr }">{{ toast }}</div>
    </transition>
  </section>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref, computed } from 'vue'
  import type { SecurityPolicyRule } from '../../../core/types'
  import { useSecurityPolicies } from './useSecurityPolicies'
  import * as policyService from '../../../core/security/policyRuleService'
  import SecurityPageHeader from './SecurityPageHeader.vue'
  import SecurityOverview from './SecurityOverview.vue'
  import PolicyToolbar from './PolicyToolbar.vue'
  import PolicyCategoryPanel from './PolicyCategoryPanel.vue'
  import PolicyTable from './PolicyTable.vue'
  import PolicyPagination from './PolicyPagination.vue'
  import PolicyEditorDrawer from './editor/PolicyEditorDrawer.vue'

  const { all, error, load, refresh, dispose } = useSecurityPolicies()

  /** 轻提示文案 */
  const toast = ref('')
  /** 提示是否为错误态 */
  const toastErr = ref(false)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  /** 编辑抽屉开关 */
  const editorOpen = ref(false)
  /** 当前编辑对象 id（null=新建） */
  const editingId = ref<string | null>(null)
  /** 当前编辑策略对象 */
  const editing = computed<SecurityPolicyRule | null>(
    () => all.value.find((p) => p.id === editingId.value) ?? null
  )

  onMounted(load)
  onUnmounted(() => {
    dispose()
    if (toastTimer) clearTimeout(toastTimer)
  })

  /** 新建 */
  function onCreate(): void {
    editingId.value = null
    editorOpen.value = true
  }

  /** 编辑 */
  function onEdit(id: string): void {
    editingId.value = id
    editorOpen.value = true
  }

  /** 保存完成：关闭抽屉、刷新、提示 */
  async function onSaved(name: string): Promise<void> {
    editorOpen.value = false
    await refresh()
    showToast(`已保存策略「${name}」`)
  }

  /** 复制策略（真实服务） */
  async function onCopy(id: string): Promise<void> {
    try {
      await policyService.copyPolicy(id)
      await refresh()
      showToast('已复制策略')
    } catch (e) {
      showToast((e as Error)?.message ?? '复制失败', true)
    }
  }

  /** 删除策略（内置禁删，二次确认弹窗 S3 接入，本阶段用原生 confirm） */
  async function onRemove(id: string): Promise<void> {
    if (!window.confirm('确定删除该安全策略？此操作不可撤销。')) return
    try {
      await policyService.removePolicy(id)
      await refresh()
      showToast('已删除策略')
    } catch (e) {
      showToast((e as Error)?.message ?? '删除失败', true)
    }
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
  .security-page {
    container-type: inline-size;
    container-name: security-page;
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

  .policy-workspace {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }

  /* 仅在内容区真的很窄（<640）时才堆叠：分类置顶全宽、主体在下。
     两栏（220 分类 + 弹性主区）比 Skills 三栏更省宽，断点从 860 下调到 640，
     使侧边栏+聊天面板同开、内容区约 840 时仍保持「左窄分类 + 右侧内容」而不塌成单栏。 */
  @container security-page (max-width: 640px) {
    .policy-workspace {
      flex-direction: column;
    }

    .policy-workspace :deep(.cat-panel) {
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
