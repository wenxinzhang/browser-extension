<!--
  Skills 管理页标题区
  左：标题 + 副标题；右：查看使用指南。
-->
<template>
  <header class="skills-header">
    <div class="head-text">
      <h1 class="head-title">Skills 管理</h1>
      <p class="head-sub">管理智能体可调用的技能：分类、触发规则、权限与运行监控。</p>
    </div>
    <button class="guide-btn" type="button" @click="openGuide">
      <BookIcon :size="16" />
      查看使用指南
    </button>
  </header>
</template>

<script setup lang="ts">
  import { BookIcon } from '../../../sidepanel/ui/icons'

  /** 打开使用指南（暂指向占位帮助分区） */
  function openGuide(): void {
    const url = new URL(window.location.href)
    url.searchParams.set('tab', 'help')
    window.open(url.toString(), '_blank', 'noopener')
  }
</script>

<style scoped>
  .skills-header {
    display: flex;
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

  .guide-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .guide-btn:hover {
    background: var(--set-primary-light);
  }
</style>
