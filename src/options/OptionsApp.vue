<!--
  独立设置页入口
  两栏布局：左侧导航 + 右侧内容主体。各分区内容由 SettingsLayout 按当前 tab 切换。
  所有配置只存本地。日常浏览网页时的智能体为原生 Side Panel，不在本页范围。
-->
<template>
  <SettingsLayout />
</template>

<script setup lang="ts">
  import SettingsLayout from './settings/SettingsLayout.vue'
</script>

<!--
  设置页设计变量提升到文档根（非 scoped 全局样式）。
  Skill/Tool 等弹层经 teleport 挂到 body（脱离 .skills-page 的容器查询包含块，
  并避开布局根的 :inert），位于 .settings-layout 作用域之外。变量若只定义在布局根，
  弹层将取不到值：背景透明、边框/文字色失效，后层内容透出叠字。定义在 :root 后，
  布局内与 teleport 弹层统一继承。本样式仅进入 options 文档，不影响独立的 Side Panel。
-->
<style>
  :root {
    --set-primary: #246bfd;
    --set-primary-hover: #1d5ce0;
    --set-primary-light: #eaf1ff;
    --set-page-bg: #f5f7fa;
    --set-card-bg: #ffffff;
    --set-border: #e8edf5;
    --set-border-strong: #dde5f0;
    --set-hover-bg: #f2f5fa;
    --set-text-primary: #1f2733;
    --set-text-secondary: #6b7280;
    --set-text-placeholder: #9aa4b2;
    --set-danger: #f56c6c;
    --set-success: #22c55e;
  }
</style>
