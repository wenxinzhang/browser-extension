<!--
  设置页两栏骨架：左侧导航 + 右侧内容主体。
  内容主体按 activeTab 切换：基础/技能/MCP/记忆挂接现有 section；模型设置在 S3 接入；
  导入导出/帮助为占位分区。主色等设计变量作用域隔离在本布局根（不污染 Side Panel）。
-->
<template>
  <!-- 有页内模态弹层打开时，把整个布局（侧边栏 + 主体）设为 inert：
       键盘无法 Tab 到背景任何控件，形成真正的模态焦点约束。
       弹层 teleport 到 body、在本布局根之外，不受 inert 影响仍可交互。 -->
  <div class="settings-layout" :inert="modalOpen">
    <SettingsSidebar />
    <main class="settings-body">
      <ModelSettings v-if="activeTab === 'models'" />
      <BasicSettings v-else-if="activeTab === 'basic'" />
      <SkillsManagementPage v-else-if="activeTab === 'skills'" />
      <McpSection v-else-if="activeTab === 'mcp'" />
      <MemoryCenterPage v-else-if="activeTab === 'memory'" />
      <ToolPermissionPage v-else-if="activeTab === 'tools'" />
      <RunLogPage v-else-if="activeTab === 'logs'" />
      <SecurityPolicyPage v-else-if="activeTab === 'security'" />
      <BackupSyncPage v-else-if="activeTab === 'backup'" />
      <PlaceholderPanel
        v-else-if="activeTab === 'import-export'"
        title="导入/导出设置"
        desc="备份或迁移你的模型、技能与偏好配置。该能力正在开发中。"
        :icon="ImportExportIcon"
      />
      <PlaceholderPanel
        v-else
        title="帮助与反馈"
        desc="查看使用文档、提交问题与建议。该能力正在开发中。"
        :icon="HelpIcon"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
  import { useSettingsNav } from './useSettingsNav'
  import { useSettingsModal } from './useSettingsModal'
  import SettingsSidebar from './SettingsSidebar.vue'
  import PlaceholderPanel from './PlaceholderPanel.vue'
  import ModelSettings from './ModelSettings.vue'
  import BasicSettings from './BasicSettings.vue'
  import SkillsManagementPage from './skills/SkillsManagementPage.vue'
  import McpSection from '../../sidepanel/ui/McpSection.vue'
  import MemoryCenterPage from './memory/MemoryCenterPage.vue'
  import ToolPermissionPage from './tools/ToolPermissionPage.vue'
  import SecurityPolicyPage from './security/SecurityPolicyPage.vue'
  import RunLogPage from './logs/RunLogPage.vue'
  import BackupSyncPage from './backup/BackupSyncPage.vue'
  import { ImportExportIcon, HelpIcon } from '../../sidepanel/ui/icons'

  const { activeTab } = useSettingsNav()
  const { modalOpen } = useSettingsModal()
</script>

<style scoped>
  /*
    设计变量（--set-*）已提升到 options 文档 :root（见 OptionsApp.vue），
    以便 teleport 到 body 的弹层也能继承。此处不再重复定义，仅保留下方
    --ag-* 到 --set-* 的别名映射（供布局内挂接的 McpSection 复用设置页色板）。
  */
  .settings-layout {
    /*
      作用域内把旧的 --ag-* 别名映射到 --set-*：
      挂接进来的 McpSection 内部样式引用 --ag-*（记忆分区已换成原生 --set-* 的记忆中心页），
      CSS 变量沿 DOM 继承，这里在设置页根覆盖后，该旧 section 自动采用设置页色板，
      与 BasicSettings/ModelSettings 视觉统一；全局 :root 的 --ag-* 仍供 Side Panel 使用，不受影响。
    */
    --ag-primary: var(--set-primary);
    --ag-primary-hover: var(--set-primary-hover);
    --ag-primary-light: var(--set-primary-light);
    --ag-page-bg: var(--set-page-bg);
    --ag-card-bg: var(--set-card-bg);
    --ag-border: var(--set-border);
    --ag-border-strong: var(--set-border-strong);
    --ag-text-primary: var(--set-text-primary);
    --ag-text-secondary: var(--set-text-secondary);
    --ag-text-placeholder: var(--set-text-placeholder);
    --ag-danger: var(--set-danger);
    --ag-success: var(--set-success);

    display: grid;
    grid-template-columns: 240px 1fr;
    min-height: 100vh;
    background: var(--set-page-bg);
  }

  .settings-body {
    height: 100vh;
    /* 上留白收窄，让内容整体上移，避免右列底部操作条被视口下沿切掉 */
    padding: 18px 40px 24px;
    overflow-y: auto;
  }
</style>
