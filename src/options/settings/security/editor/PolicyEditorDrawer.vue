<!--
  新建/编辑策略抽屉（右侧滑入，teleport 到 body）
  顶部标题 + 页签栏；页签内容只属于当前策略详情（不放页面顶部）。
  S2 实现：基本信息 / 适用范围 / 执行动作；规则条件·审批·关联资源·命中日志·版本记录于 S3/S4 接入。
  保存经 policyRuleService.create/update；名称/code 唯一/优先级校验在服务层 + 此处双重。
-->
<template>
  <teleport to="body">
    <div class="drawer-mask" @click.self="emit('close')">
      <div class="drawer-box" role="dialog" aria-modal="true" :aria-label="title">
        <header class="drawer-head">
          <h3 class="drawer-title">{{ title }}</h3>
          <button class="close-btn" type="button" aria-label="关闭" @click="emit('close')">
            <CloseIcon :size="18" />
          </button>
        </header>

        <nav class="tab-bar" role="tablist">
          <button
            v-for="t in TABS"
            :key="t.key"
            class="tab"
            :class="{ active: activeTab === t.key }"
            type="button"
            role="tab"
            :aria-selected="activeTab === t.key"
            @click="activeTab = t.key"
          >
            {{ t.label }}
          </button>
        </nav>

        <div class="drawer-body">
          <PolicyBasicInfo v-show="activeTab === 'basic'" :draft="draft" />
          <PolicyScopeConfig v-show="activeTab === 'scope'" :draft="draft" :options="scopeOptions" />
          <PolicyActionConfig v-show="activeTab === 'action'" :draft="draft" />
          <PolicyConditionBuilder v-show="activeTab === 'conditions'" :draft="draft" />
          <PolicyApprovalConfig v-show="activeTab === 'approval'" :draft="draft" />
          <PolicyResourceRelations v-show="activeTab === 'resources'" :draft="draft" :options="scopeOptions" />
          <PolicyHitLogs v-show="activeTab === 'hitlogs'" :policy-id="props.policy?.id ?? null" />
          <PolicyVersionPanel
            v-show="activeTab === 'versions'"
            :policy-id="props.policy?.id ?? null"
            @restored="emit('saved', $event)"
          />

          <p v-if="formError" class="error">{{ formError }}</p>
        </div>

        <footer class="drawer-foot">
          <button class="btn-ghost" type="button" @click="emit('close')">取消</button>
          <button class="btn-primary" type="button" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </footer>
      </div>

      <!-- 冲突确认弹窗 -->
      <PolicyConflictDialog
        v-if="conflicts.length"
        :conflicts="conflicts"
        @cancel="conflicts = []"
        @confirm="confirmConflict"
      />
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
  import type { SecurityPolicyRule } from '../../../../core/types'
  import { CloseIcon } from '../../../../sidepanel/ui/icons'
  import { useSettingsModal } from '../../useSettingsModal'
  import * as policyService from '../../../../core/security/policyRuleService'
  import { useSecurityPolicies } from '../useSecurityPolicies'
  import { blankDraft, cloneDraft, type PolicyDraft } from './policyDraft'
  import { loadScopeOptions, type ScopeOptions } from './scopeOptions'
  import PolicyBasicInfo from './PolicyBasicInfo.vue'
  import PolicyScopeConfig from './PolicyScopeConfig.vue'
  import PolicyActionConfig from './PolicyActionConfig.vue'
  import PolicyConditionBuilder from './PolicyConditionBuilder.vue'
  import PolicyApprovalConfig from './PolicyApprovalConfig.vue'
  import PolicyResourceRelations from './PolicyResourceRelations.vue'
  import PolicyHitLogs from './PolicyHitLogs.vue'
  import PolicyVersionPanel from './PolicyVersionPanel.vue'
  import PolicyConflictDialog from '../dialogs/PolicyConflictDialog.vue'
  import type { PolicyConflict } from '../policyFilter'

  const props = defineProps<{ policy: SecurityPolicyRule | null }>()
  const emit = defineEmits<{ close: []; saved: [name: string] }>()

  const { category, all } = useSecurityPolicies()

  /** 页签定义 */
  const TABS = [
    { key: 'basic', label: '基本信息' },
    { key: 'scope', label: '适用范围' },
    { key: 'action', label: '执行动作' },
    { key: 'conditions', label: '规则条件' },
    { key: 'approval', label: '审批规则' },
    { key: 'resources', label: '关联资源' },
    { key: 'hitlogs', label: '命中日志' },
    { key: 'versions', label: '版本记录' }
  ] as const
  type TabKey = (typeof TABS)[number]['key']

  const activeTab = ref<TabKey>('basic')
  const isEdit = computed(() => props.policy !== null)
  const title = computed(() => (isEdit.value ? '编辑安全策略' : '新建安全策略'))

  /** 草稿：编辑克隆现有，新建取空白（预选当前分类） */
  const draft = reactive<PolicyDraft>(
    props.policy ? cloneDraft(props.policy) : blankDraft(category.value)
  )

  const saving = ref(false)
  const formError = ref<string | null>(null)

  /** 适用范围下拉选项（真实工具/Skill/MCP） */
  const scopeOptions = ref<ScopeOptions>({ tools: [], skills: [], mcpServers: [] })
  onMounted(async () => {
    scopeOptions.value = await loadScopeOptions()
  })

  // 抽屉挂载即计入全局模态态（布局根施加 inert，键盘无法 Tab 到侧边栏）
  const { openModal, closeModal } = useSettingsModal()
  onMounted(openModal)
  onUnmounted(closeModal)

  // 仅当"切换到不同策略"（id 变化）时重置草稿：避免同一策略因列表刷新（如其它标签页
  // 广播 SECURITY_POLICY_UPDATED 导致 all 换新引用）触发 editing 重算，从而冲掉未保存的编辑。
  watch(
    () => props.policy?.id,
    () => {
      Object.assign(draft, props.policy ? cloneDraft(props.policy) : blankDraft(category.value))
      activeTab.value = 'basic'
      formError.value = null
    }
  )

  /** 待确认的冲突（非空=弹冲突对话框） */
  const conflicts = ref<PolicyConflict[]>([])

  /**
   * 保存（新建或更新）：本地必填校验 → 服务层唯一性/优先级校验 → 冲突检测（有冲突弹窗阻断）。
   * 冲突确认后走 commit() 强制保存。
   */
  async function save(): Promise<void> {
    formError.value = null
    const localErr = validateLocal()
    if (localErr) {
      formError.value = localErr
      return
    }
    saving.value = true
    try {
      const errors = policyService.validatePolicy(toRule(), all.value)
      if (errors.length) {
        formError.value = errors[0]
        return
      }
      // 冲突检测：有冲突则弹窗，交由用户决定是否强制保存
      const found = await policyService.detectConflicts(toRule())
      if (found.length) {
        conflicts.value = found
        return
      }
      await commit()
    } catch (e) {
      formError.value = (e as Error)?.message ?? '保存失败'
    } finally {
      saving.value = false
    }
  }

  /** 用户在冲突弹窗点"仍然保存" */
  async function confirmConflict(): Promise<void> {
    conflicts.value = []
    saving.value = true
    try {
      await commit()
    } catch (e) {
      formError.value = (e as Error)?.message ?? '保存失败'
    } finally {
      saving.value = false
    }
  }

  /** 实际写入（新建或更新）并通知父级 */
  async function commit(): Promise<void> {
    if (isEdit.value && props.policy) {
      await policyService.updatePolicy(props.policy.id, buildPatch())
    } else {
      await policyService.createPolicy(buildCreateInput())
    }
    emit('saved', draft.name.trim())
  }

  /** 本地必填校验（返回第一条错误信息，null=通过） */
  function validateLocal(): string | null {
    if (!draft.name.trim()) return '策略名称不能为空'
    if (!draft.code.trim()) return '策略标识不能为空'
    if (!Number.isInteger(draft.priority) || draft.priority < 1) return '生效优先级须为不小于 1 的整数'
    return null
  }

  /** 草稿转完整策略（供服务层校验；id 用现有或空串） */
  function toRule(): SecurityPolicyRule {
    return { ...draft, name: draft.name.trim(), code: draft.code.trim() }
  }

  /** 新建入参 */
  function buildCreateInput() {
    const { id, version, status, createdAt, updatedAt, ...rest } = toRule()
    void id
    void version
    void status
    void createdAt
    void updatedAt
    return { ...rest, enabled: draft.enabled }
  }

  /**
   * 更新 patch（只提交可编辑字段）。
   * 显式排除 status：状态由服务层 deriveStatus 依 enabled 重算，草稿持有的是打开时的旧快照，
   * 回写会覆盖抽屉打开期间发生的真实状态变化（与 buildCreateInput 对称）。
   */
  function buildPatch(): Partial<SecurityPolicyRule> {
    const { id, version, status, createdAt, updatedAt, builtin, ...rest } = toRule()
    void id
    void version
    void status
    void createdAt
    void updatedAt
    void builtin
    return rest
  }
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

  .drawer-box {
    display: flex;
    flex-direction: column;
    width: 680px;
    max-width: calc(100vw - 32px);
    height: 100vh;
    background: var(--set-card-bg);
    box-shadow: 0 12px 48px rgb(0 0 0 / 20%);
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .drawer-title {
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

  .tab-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 0 12px;
    border-bottom: 1px solid var(--set-border);
  }

  .tab {
    padding: 10px 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .tab:hover {
    color: var(--set-text-primary);
  }

  .tab.active {
    font-weight: 600;
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .drawer-body {
    flex: 1;
    padding: 20px;
    overflow-y: auto;
  }

  .placeholder {
    padding: 40px 8px;
    text-align: center;
    color: var(--set-text-secondary);
  }

  .placeholder p {
    margin: 0 0 6px;
    font-size: 13px;
  }

  .placeholder .hint {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .error {
    padding: 8px 12px;
    margin: 12px 0 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fdeeee;
    border-radius: 8px;
  }

  .drawer-foot {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding: 14px 20px;
    border-top: 1px solid var(--set-border);
  }

  .btn-ghost,
  .btn-primary {
    height: 36px;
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

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:disabled {
    cursor: not-allowed;
    background: var(--set-text-placeholder);
  }
</style>
