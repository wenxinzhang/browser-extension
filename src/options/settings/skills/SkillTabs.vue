<!--
  Skills 主页来源页签
  渲染「已安装 / 内置技能」两个有数据的页签 + 计数徽标。
  市场 / 导入记录 暂无本地数据，故不渲染（避免点进空视图）。
  切换页签经 useSkillsAdmin.setTab（会重置下层筛选、页码与选中）。
-->
<template>
  <nav class="skill-tabs" role="tablist" aria-label="技能来源">
    <button
      v-for="t in tabs"
      :key="t.key"
      class="tab"
      :class="{ active: activeTab === t.key }"
      role="tab"
      :aria-selected="activeTab === t.key"
      type="button"
      @click="setTab(t.key)"
    >
      {{ t.label }}
      <span class="tab-count">{{ tabCounts[t.key] }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { SKILL_TABS, type SkillTabKey } from './skillTabs'

  const { activeTab, tabCounts, setTab } = useSkillsAdmin()

  /** 只展示本地有数据的页签（已安装 / 内置技能） */
  const VISIBLE: readonly SkillTabKey[] = ['installed', 'builtin']
  const tabs = computed(() => SKILL_TABS.filter((t) => VISIBLE.includes(t.key)))
</script>

<style scoped>
  .skill-tabs {
    display: flex;
    gap: 24px;
    border-bottom: 1px solid var(--set-border);
  }

  .tab {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    padding: 12px 2px;
    margin-bottom: -1px;
    font-size: 14px;
    font-weight: 500;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .tab:hover {
    color: var(--set-text-primary);
  }

  .tab.active {
    font-weight: 600;
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 999px;
  }

  .tab.active .tab-count {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }
</style>
