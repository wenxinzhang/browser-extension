<!--
  设置页左侧导航栏
  顶部 Logo + 版本；主导航（基础/模型/技能/MCP/记忆）；底部次级导航（导入导出/帮助）。
  导航项由 useSettingsNav 的 activeTab 驱动，点击切换并写入 URL。
-->
<template>
  <aside class="settings-sidebar">
    <!-- 品牌区 -->
    <div class="brand">
      <div class="brand-logo">N</div>
      <div class="brand-text">
        <div class="brand-name">智能体助手</div>
        <!-- 版本号读自 manifest，保证与真实构建一致，不写死 -->
        <div class="brand-version">版本 {{ version }}</div>
      </div>
    </div>

    <!-- 主导航 -->
    <nav class="nav-group" aria-label="主导航">
      <SettingsNavItem
        v-for="item in mainItems"
        :key="item.tab"
        :label="item.label"
        :icon="item.icon"
        :active="activeTab === item.tab"
        @select="setTab(item.tab)"
      />
    </nav>

    <!-- MCP 独立分组：上下各一条分割线 -->
    <div class="nav-divider" role="separator"></div>
    <nav class="nav-group" aria-label="MCP 导航">
      <SettingsNavItem
        v-for="item in mcpItems"
        :key="item.tab"
        :label="item.label"
        :icon="item.icon"
        :active="activeTab === item.tab"
        @select="setTab(item.tab)"
      />
    </nav>
    <div class="nav-divider" role="separator"></div>

    <!-- 底部次级导航 -->
    <nav class="nav-group nav-bottom" aria-label="次要导航">
      <SettingsNavItem
        v-for="item in bottomItems"
        :key="item.tab"
        :label="item.label"
        :icon="item.icon"
        :active="activeTab === item.tab"
        @select="setTab(item.tab)"
      />
    </nav>
  </aside>
</template>

<script setup lang="ts">
  import type { Component } from 'vue'
  import { useSettingsNav, type SettingsTab } from './useSettingsNav'
  import SettingsNavItem from './SettingsNavItem.vue'
  import {
    SlidersIcon,
    CubeIcon,
    GridIcon,
    ServerIcon,
    DatabaseIcon,
    ShieldIcon,
    ActivityIcon,
    ShieldCheckIcon,
    RefreshIcon,
    ImportExportIcon,
    HelpIcon
  } from '../../sidepanel/ui/icons'

  /** 扩展版本号：读自 manifest，保证与真实构建一致（非硬编码） */
  const version = chrome.runtime.getManifest().version

  const { activeTab, setTab } = useSettingsNav()

  /** 一个导航项定义 */
  interface NavDef {
    tab: SettingsTab
    label: string
    icon: Component
  }

  /** 主导航项（对齐参考图顺序与命名） */
  const mainItems: NavDef[] = [
    { tab: 'basic', label: '基础设置', icon: SlidersIcon },
    { tab: 'models', label: '模型设置', icon: CubeIcon },
    { tab: 'skills', label: 'Skills 管理', icon: GridIcon },
    { tab: 'memory', label: '记忆中心', icon: DatabaseIcon },
    { tab: 'tools', label: '工具权限', icon: ShieldIcon },
    { tab: 'logs', label: '运行日志', icon: ActivityIcon },
    { tab: 'security', label: '安全策略', icon: ShieldCheckIcon }
  ]

  /** MCP 与备份分组（参考图中以分割线与上下组隔开） */
  const mcpItems: NavDef[] = [
    { tab: 'mcp', label: 'MCP Server', icon: ServerIcon },
    { tab: 'backup', label: '备份与同步', icon: RefreshIcon }
  ]

  /** 底部次级导航项 */
  const bottomItems: NavDef[] = [
    { tab: 'import-export', label: '导入/导出设置', icon: ImportExportIcon },
    { tab: 'help', label: '帮助与反馈', icon: HelpIcon }
  ]
</script>

<style scoped>
  .settings-sidebar {
    display: flex;
    flex-direction: column;
    width: 240px;
    height: 100vh;
    padding: 24px 16px;
    background: var(--set-card-bg);
    border-right: 1px solid var(--set-border);
  }

  .brand {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 0 8px 24px;
  }

  .brand-logo {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    background: var(--set-primary);
    border-radius: 10px;
  }

  .brand-name {
    font-size: 16px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .brand-version {
    margin-top: 2px;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .nav-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .nav-divider {
    height: 1px;
    margin: 12px 8px;
    background: var(--set-border);
  }

  /* 第二条分割线（MCP 与底部之间）随底部组一起被顶到下方 */
  .nav-divider + .nav-group + .nav-divider {
    margin-top: auto;
  }

  .nav-bottom {
    margin-top: 0;
  }
</style>
