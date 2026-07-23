<!--
  Skills 管理页标题区
  左：标题 + 副标题；右：HUB 导入 / ZIP 导入。两个导入动作上抛给页面处理。
-->
<template>
  <header class="skills-header">
    <div class="head-text">
      <h1 class="head-title">Skills 管理</h1>
      <p class="head-sub">管理智能体可调用的技能，支持安装、启停、编辑与导入。</p>
    </div>
    <div class="head-actions">
      <button class="hub-btn" type="button" @click="emit('hub')">
        <LinkIcon :size="16" />
        HUB 导入
      </button>
      <button class="zip-btn" type="button" @click="emit('zip')">
        <UploadIcon :size="16" />
        ZIP 导入
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
  import { LinkIcon, UploadIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{ hub: []; zip: [] }>()
</script>

<style scoped>
  .skills-header {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
  }

  .head-title {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .head-sub {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .hub-btn,
  .zip-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  /* HUB 导入：次要按钮（描边） */
  .hub-btn {
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .hub-btn:hover {
    background: var(--set-hover-bg);
  }

  /* ZIP 导入：主按钮（实心） */
  .zip-btn {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .zip-btn:hover {
    background: var(--set-primary-hover);
  }

  .head-actions {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: flex-end;
  }
</style>
