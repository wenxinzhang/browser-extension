<!--
  模型设置底部操作条
  测试（用当前草稿测连通性，不落库）/ 取消（还原草稿）/ 保存配置（校验 + 落库）。
  仅在有选中模型时可用；测试或保存进行中三键统一禁用。
-->
<template>
  <div class="footer-actions">
    <button
      class="btn btn-ghost btn-test"
      type="button"
      :disabled="!draft || saving || testing"
      @click="$emit('test')"
    >
      {{ testing ? '测试中…' : '测试' }}
    </button>
    <button class="btn btn-ghost" type="button" :disabled="!draft || saving || testing" @click="$emit('cancel')">取消</button>
    <button class="btn btn-primary" type="button" :disabled="!draft || saving || testing" @click="$emit('save')">
      {{ saving ? '保存中…' : '保存配置' }}
    </button>
  </div>
</template>

<script setup lang="ts">
  import { useModelSettings } from '../../sidepanel/composables/useModelSettings'

  const { draft, saving, testing } = useModelSettings()

  defineEmits<{
    /** 测试连通性 */
    (e: 'test'): void
    /** 取消编辑 */
    (e: 'cancel'): void
    /** 保存配置 */
    (e: 'save'): void
  }>()
</script>

<style scoped>
  .footer-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  /* 测试按钮靠最左，取消/保存靠右分组：用 auto 右外边距把二者推开 */
  .btn-test {
    margin-right: auto;
  }

  .btn {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 42px;
    padding: 0 14px;
    font-size: 14px;
    /* 窄栏下禁止中文被挤成竖排换行（去掉图标后仍留一道保险） */
    white-space: nowrap;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-ghost:not(:disabled):hover {
    background: var(--set-hover-bg);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:not(:disabled):hover {
    background: var(--set-primary-hover);
  }
</style>
