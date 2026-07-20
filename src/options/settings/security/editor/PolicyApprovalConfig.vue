<!--
  编辑器·审批规则页签
  是否需审批 + 审批人（角色/用户，配置态）+ 超时/超时动作 + 二次确认。
  多人审批/审批人 UI 已就绪，运行时降级为现有二次确认/审批开关（诚实标注）。
-->
<template>
  <form class="form" @submit.prevent>
    <label class="check">
      <input v-model="draft.approval.required" type="checkbox" />
      命中该策略时需要人工审批
    </label>

    <div v-if="draft.approval.required" class="sub">
      <p class="note">
        本项目为单用户扩展，暂无多角色/审批人体系。以下审批人配置将被保存，运行时当前降级为单人审批/二次确认。
      </p>

      <div class="field">
        <span class="label">审批角色<span class="tag-config">配置项</span></span>
        <TagInput v-model="draft.approval.approverRoleIds" placeholder="输入审批角色后回车" />
      </div>
      <div class="field">
        <span class="label">审批人<span class="tag-config">配置项</span></span>
        <TagInput v-model="draft.approval.approverUserIds" placeholder="输入审批人标识后回车" />
      </div>

      <div class="grid">
        <label class="field">
          <span class="label">所需审批人数</span>
          <input v-model.number="draft.approval.requiredApproverCount" type="number" min="1" class="input" placeholder="1" />
        </label>
        <label class="field">
          <span class="label">超时时间（秒）</span>
          <input v-model.number="draft.approval.timeoutSeconds" type="number" min="0" class="input" placeholder="不限" />
        </label>
      </div>

      <label class="field">
        <span class="label">超时后动作</span>
        <select v-model="draft.approval.timeoutAction" class="input">
          <option :value="undefined">— 不设置 —</option>
          <option value="deny">阻止执行</option>
          <option value="allow">直接允许</option>
          <option value="alert">触发告警</option>
        </select>
      </label>

      <label class="check">
        <input v-model="draft.approval.allowSelfApproval" type="checkbox" />
        允许发起人自审批
      </label>
    </div>

    <hr class="sep" />

    <label class="check">
      <input v-model="secondConfirm" type="checkbox" />
      执行前需要用户二次确认（已接运行时）
    </label>
    <label v-if="secondConfirm" class="field">
      <span class="label">二次确认提示文案</span>
      <input v-model="draft.approval.secondConfirmMessage" class="input" placeholder="向用户展示的确认说明" />
    </label>
  </form>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SecurityPolicyRule } from '../../../../core/types'
  import TagInput from './TagInput.vue'

  const props = defineProps<{ draft: SecurityPolicyRule }>()

  /** 二次确认开关（映射 approval.requireSecondConfirm，默认 false） */
  const secondConfirm = computed<boolean>({
    get: () => !!props.draft.approval.requireSecondConfirm,
    set: (v) => {
      props.draft.approval.requireSecondConfirm = v
    }
  })
</script>

<style scoped>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .sub {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    background: var(--set-page-bg);
    border-radius: 10px;
  }

  .note {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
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

  .label {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .tag-config {
    padding: 0 6px;
    font-size: 11px;
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
    border-radius: 4px;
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

  .input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .sep {
    margin: 0;
    border: none;
    border-top: 1px solid var(--set-border);
  }
</style>
