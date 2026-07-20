<!--
  高级配置面板（右栏下）
  超时时间（秒）+ 重试次数。绑定 draft.timeout / draft.retryCount。
  这两项由请求层 fetchWithRetry 真实执行，非纯展示。
-->
<template>
  <section v-if="draft" class="adv-panel">
    <h2 class="panel-title">高级配置</h2>

    <label class="field">
      <span class="field-label">超时时间（秒）</span>
      <input
        class="field-input"
        :class="{ invalid: errors.timeout }"
        type="number"
        min="1"
        :value="draft.timeout"
        @input="setNum('timeout', $event)"
      />
      <span v-if="errors.timeout" class="field-err">{{ errors.timeout }}</span>
    </label>

    <label class="field">
      <span class="field-label">重试次数</span>
      <input
        class="field-input"
        :class="{ invalid: errors.retryCount }"
        type="number"
        min="0"
        :value="draft.retryCount"
        @input="setNum('retryCount', $event)"
      />
      <span v-if="errors.retryCount" class="field-err">{{ errors.retryCount }}</span>
      <span class="field-hint">请求超时或失败时，自动重试的次数</span>
    </label>
  </section>
</template>

<script setup lang="ts">
  import type { ModelConfig } from '../../core/types'
  import { useModelSettings } from '../../sidepanel/composables/useModelSettings'

  const { draft, errors, updateDraft } = useModelSettings()

  /**
   * 更新数值字段（空值容错为 0，交由校验拦截）
   * @param key 数值字段名
   * @param e 输入事件
   */
  function setNum(key: 'timeout' | 'retryCount', e: Event): void {
    const n = Number((e.target as HTMLInputElement).value)
    updateDraft({ [key]: Number.isFinite(n) ? n : 0 } as Partial<ModelConfig>)
  }
</script>

<style scoped>
  .adv-panel {
    padding: 20px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .panel-title {
    margin: 0 0 16px;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 16px;
  }

  .field:last-child {
    margin-bottom: 0;
  }

  .field-label {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .field-input {
    width: 100%;
    height: 42px;
    padding: 0 12px;
    font-size: 14px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .field-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .field-input.invalid {
    border-color: var(--set-danger);
  }

  .field-err {
    font-size: 12px;
    color: var(--set-danger);
  }

  .field-hint {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }
</style>
