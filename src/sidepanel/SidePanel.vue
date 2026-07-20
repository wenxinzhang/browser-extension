<!--
  浏览器原生侧边栏 SidePanel —— 外壳
  仅承载对话视图；设置改由底部齿轮打开独立设置页（chrome.runtime.openOptionsPage）。
-->
<template>
  <div class="sp">
    <ChatView />
  </div>
</template>

<script setup lang="ts">
  import ChatView from './ui/ChatView.vue'
</script>

<style scoped>
  .sp {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100vh;
    background: var(--ag-card-bg);
  }
</style>
