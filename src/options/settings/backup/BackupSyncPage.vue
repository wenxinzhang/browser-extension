<!--
  备份与同步 页面骨架（S1）
  页头 + 两张能力卡片：GitHub 云端备份 / 本地磁盘备份。
  S1 仅搭骨架并展示真实配置的启用状态；登录、备份、恢复、选目录等交互在 S2~S6 逐步接入。
-->
<template>
  <div class="backup-page">
    <header class="bk-header">
      <div class="bk-header-text">
        <h1 class="bk-title">备份与同步</h1>
        <p class="bk-subtitle">
          把身份/画像与技能工具目录备份到 GitHub 私有仓库，把项目长期记忆 memory.md
          备份到本地磁盘。云端支持定时推送与恢复，本地支持任意目录与后台定时。
        </p>
      </div>
    </header>

    <section class="bk-cards">
      <!-- GitHub 云端备份（S2：鉴权 + 仓库配置） -->
      <GithubBackupCard />

      <!-- 本地磁盘备份（S5：双通道） -->
      <LocalBackupCard />
    </section>
  </div>
</template>

<script setup lang="ts">
  import GithubBackupCard from './GithubBackupCard.vue'
  import LocalBackupCard from './LocalBackupCard.vue'
</script>

<style scoped>
  .backup-page {
    container: backup-page / inline-size;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .bk-title {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .bk-subtitle {
    max-width: 640px;
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--set-text-secondary);
  }

  .bk-cards {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 16px;
  }

  @container backup-page (max-width: 720px) {
    .bk-cards {
      grid-template-columns: 1fr;
    }
  }
</style>
