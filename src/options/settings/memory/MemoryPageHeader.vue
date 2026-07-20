<!--
  记忆中心页头
  标题 + 副标题 + 右上「查看使用指南」。标题为分区内标题，不占顶部横向页签。
-->
<template>
  <header class="mem-header">
    <div class="mem-header-text">
      <h1 class="mem-title">记忆中心</h1>
      <p class="mem-subtitle">
        管理智能体的长期记忆文件：查看、编辑、版本回溯与权限控制。所有记忆仅存本地。
      </p>
    </div>
    <button class="guide-btn" type="button" @click="onGuide">
      <BookIcon :size="16" />
      <span>查看使用指南</span>
    </button>
  </header>
</template>

<script setup lang="ts">
  import { BookIcon } from '../../../sidepanel/ui/icons'

  /** 打开使用指南（暂占位：文档模块接入后替换为真实链接） */
  function onGuide(): void {
    window.alert('使用指南文档正在编写中。')
  }
</script>

<style scoped>
  .mem-header {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
  }

  .mem-title {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .mem-subtitle {
    max-width: 640px;
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--set-text-secondary);
  }

  .guide-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    padding: 8px 14px;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-primary-light);
    border: 1px solid transparent;
    border-radius: 8px;
  }

  .guide-btn:hover {
    border-color: var(--set-primary);
  }
</style>
