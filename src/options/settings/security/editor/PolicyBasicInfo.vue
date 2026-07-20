<!--
  编辑器·基本信息页签
  名称/标识/说明/分类/类型/状态开关/风险等级/优先级/生效时间。draft 双向绑定。
-->
<template>
  <form class="form" @submit.prevent>
    <div class="grid">
      <label class="field grow">
        <span class="label">策略名称 *</span>
        <input v-model="draft.name" class="input" placeholder="如 管理员全权限访问" :disabled="lockCore" />
      </label>
      <label class="field">
        <span class="label">生效优先级 *</span>
        <input v-model.number="draft.priority" type="number" min="1" class="input" />
      </label>
    </div>

    <label class="field">
      <span class="label">策略标识 code *</span>
      <input v-model="draft.code" class="input mono" placeholder="如 admin_full_access" :disabled="lockCore" />
    </label>

    <label class="field">
      <span class="label">策略说明</span>
      <textarea v-model="draft.description" rows="2" class="input" placeholder="这条策略的用途"></textarea>
    </label>

    <div class="grid">
      <label class="field">
        <span class="label">分类</span>
        <select v-model="draft.category" class="input" :disabled="lockCore">
          <option v-for="c in CATEGORY_ORDER" :key="c" :value="c">{{ CATEGORY_META[c].label }}</option>
        </select>
      </label>
      <label class="field">
        <span class="label">策略类型</span>
        <input v-model="draft.type" class="input" placeholder="如 角色权限 / 工具权限" />
      </label>
    </div>

    <div class="grid">
      <label class="field">
        <span class="label">风险等级</span>
        <select v-model="draft.riskLevel" class="input">
          <option v-for="r in RISK_LEVELS" :key="r" :value="r">{{ r }}</option>
        </select>
      </label>
      <label class="field">
        <span class="label">版本</span>
        <input class="input" :value="draft.version" disabled />
      </label>
    </div>

    <div class="grid">
      <label class="field">
        <span class="label">生效时间</span>
        <input v-model="effectiveLocal" type="datetime-local" class="input" />
      </label>
      <label class="field">
        <span class="label">失效时间</span>
        <input v-model="expiresLocal" type="datetime-local" class="input" />
      </label>
    </div>

    <label class="check enable-row">
      <input v-model="draft.enabled" type="checkbox" />
      启用该策略
    </label>
    <p v-if="lockCore" class="muted">内置策略的名称/标识/分类不可修改，可调整风险、优先级、动作与启停。</p>
  </form>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SecurityPolicyRule, SecurityRiskLevel } from '../../../../core/types'
  import { CATEGORY_META, CATEGORY_ORDER } from '../securityMeta'

  const props = defineProps<{ draft: SecurityPolicyRule }>()

  const RISK_LEVELS: SecurityRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

  /** 内置策略核心字段只读 */
  const lockCore = computed(() => !!props.draft.builtin)

  /**
   * ISO 字符串 → datetime-local 需要的 'YYYY-MM-DDTHH:mm'（本地时区）。
   * 非法/空值返回空串（输入框显示为空）。
   */
  function isoToLocal(iso: string | undefined): string {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  /** datetime-local 值 → ISO 字符串；空值转 undefined（语义上"未设置"，不存空串脏值） */
  function localToIso(local: string): string | undefined {
    if (!local) return undefined
    const d = new Date(local)
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }

  /** 生效时间（ISO ⇄ datetime-local 双向转换，避免裸绑 ISO 导致输入框静默清空） */
  const effectiveLocal = computed<string>({
    get: () => isoToLocal(props.draft.effectiveAt),
    set: (v) => {
      props.draft.effectiveAt = localToIso(v)
    }
  })

  /** 失效时间 */
  const expiresLocal = computed<string>({
    get: () => isoToLocal(props.draft.expiresAt),
    set: (v) => {
      props.draft.expiresAt = localToIso(v)
    }
  })
</script>

<style scoped>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .grid {
    display: flex;
    gap: 12px;
  }

  .field {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
  }

  .field.grow {
    flex: 2;
  }

  .label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .input {
    height: 36px;
    padding: 0 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  textarea.input {
    height: auto;
    padding: 8px 10px;
    line-height: 1.5;
    resize: vertical;
  }

  .input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .input:disabled {
    color: var(--set-text-placeholder);
    background: var(--set-page-bg);
    cursor: not-allowed;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .enable-row {
    padding-top: 4px;
  }

  .muted {
    margin: 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }
</style>
