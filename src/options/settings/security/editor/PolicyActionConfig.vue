<!--
  编辑器·执行动作页签
  命中策略后的执行动作 + 未命中默认动作 + 拒绝提示文案。
  部分动作（脱敏/限频/沙箱/告警/终止会话）标注"待运行时接入"。
-->
<template>
  <form class="form" @submit.prevent>
    <label class="field">
      <span class="label">命中后执行动作</span>
      <select v-model="draft.action" class="input">
        <option v-for="a in ACTIONS" :key="a" :value="a">
          {{ ACTION_LABEL[a] }}{{ ENFORCED.includes(a) ? '' : '（待运行时接入）' }}
        </option>
      </select>
    </label>

    <label class="field">
      <span class="label">默认动作（未命中任何条件时）</span>
      <select v-model="draft.defaultAction" class="input">
        <option :value="undefined">— 不设置 —</option>
        <option v-for="a in ACTIONS" :key="a" :value="a">{{ ACTION_LABEL[a] }}</option>
      </select>
    </label>

    <label class="field">
      <span class="label">拒绝 / 拦截提示文案</span>
      <textarea
        v-model="draft.rejectionMessage"
        rows="2"
        class="input"
        placeholder="命中拒绝动作时向用户展示的说明"
      ></textarea>
    </label>

    <p class="note">
      当前已接入运行时强制的动作：允许 / 允许并记录 / 二次确认 / 人工审批 / 阻止执行 / 限制范围。
      其余动作已可配置并保存，运行时接入将在后续阶段完成。
    </p>
  </form>
</template>

<script setup lang="ts">
  import type { SecurityPolicyRule, SecurityPolicyAction } from '../../../../core/types'
  import { ACTION_LABEL } from '../securityMeta'

  defineProps<{ draft: SecurityPolicyRule }>()

  /** 全部动作顺序 */
  const ACTIONS: SecurityPolicyAction[] = [
    'allow',
    'allow_and_log',
    'confirm',
    'approve',
    'restrict_scope',
    'deny',
    'mask',
    'readonly',
    'rate_limit',
    'sandbox',
    'alert',
    'terminate_session'
  ]

  /** 已接运行时强制的动作子集（决策 D1） */
  const ENFORCED: SecurityPolicyAction[] = ['allow', 'allow_and_log', 'confirm', 'approve', 'deny', 'restrict_scope']
</script>

<style scoped>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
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

  .note {
    padding: 10px 12px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 8px;
  }
</style>
