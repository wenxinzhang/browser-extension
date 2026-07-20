<!--
  技能详情面板（右栏）
  头部：名称/类型/风险 + 启停开关；页签：基本信息/CLI绑定/触发规则/权限控制/运行日志；
  底部：运行测试 / 查看版本 / 编辑 Skill（未选中时展示占位，按钮隐藏）。
  运行测试/版本/编辑通过事件上抛给页面（P4 打开弹层）。
-->
<template>
  <aside class="detail">
    <!-- 未选中占位 -->
    <div v-if="!skill" class="empty">
      <p class="empty-title">选择一个技能查看详情</p>
      <p class="empty-desc">在左侧列表点击任意技能，这里会显示它的配置与运行情况。</p>
    </div>

    <template v-else>
      <header class="detail-head">
        <div class="head-main">
          <span class="head-icon">{{ skill.icon }}</span>
          <div class="head-text">
            <h3 class="head-name">{{ skill.name }}</h3>
            <span class="head-sub">{{ categoryLabel }} · {{ skill.version }}</span>
          </div>
        </div>
        <div class="head-side">
          <span class="risk" :style="{ color: risk.color, background: risk.bg }">{{ risk.label }}</span>
          <label class="switch" :title="skill.enabled ? '停用' : '启用'">
            <input
              type="checkbox"
              :checked="skill.enabled"
              :disabled="skill.builtin"
              @change="emit('toggle', skill.id, ($event.target as HTMLInputElement).checked)"
            />
            <span class="slider"></span>
          </label>
        </div>
      </header>

      <!-- 页签（仅属于详情面板） -->
      <nav class="tabs" role="tablist">
        <button
          v-for="t in tabs"
          :key="t.key"
          class="tab"
          :class="{ active: activeTab === t.key }"
          role="tab"
          :aria-selected="activeTab === t.key"
          type="button"
          @click="activeTab = t.key"
        >
          {{ t.label }}
        </button>
      </nav>

      <div class="tab-body">
        <SkillBasicInfo v-if="activeTab === 'basic'" :skill="skill" />
        <SkillPlaybookInfo v-else-if="activeTab === 'playbook'" :skill="skill" />
        <SkillCliBinding v-else-if="activeTab === 'cli'" :skill="skill" />
        <SkillTriggerRules v-else-if="activeTab === 'trigger'" :skill="skill" />
        <SkillPermissionControl v-else-if="activeTab === 'perm'" :skill="skill" />
        <SkillRunLogs v-else :skill="skill" />
      </div>

      <footer class="detail-foot">
        <button class="btn-outline" type="button" @click="emit('test', skill.id)">
          <PlayIcon :size="15" /> 运行测试
        </button>
        <button class="btn-outline" type="button" @click="emit('versions', skill.id)">
          <HistoryIcon :size="15" /> 查看版本
        </button>
        <button class="btn-solid" type="button" :disabled="skill.builtin" @click="emit('edit', skill.id)">
          编辑 Skill
        </button>
      </footer>
    </template>
  </aside>
</template>

<script setup lang="ts">
  import { ref, computed, watch } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { RISK_META, CATEGORY_LABEL } from './skillMeta'
  import { PlayIcon, HistoryIcon } from '../../../sidepanel/ui/icons'
  import SkillBasicInfo from './SkillBasicInfo.vue'
  import SkillPlaybookInfo from './SkillPlaybookInfo.vue'
  import SkillCliBinding from './SkillCliBinding.vue'
  import SkillTriggerRules from './SkillTriggerRules.vue'
  import SkillPermissionControl from './SkillPermissionControl.vue'
  import SkillRunLogs from './SkillRunLogs.vue'

  const emit = defineEmits<{
    toggle: [id: string, enabled: boolean]
    test: [id: string]
    versions: [id: string]
    edit: [id: string]
  }>()

  const { selected } = useSkillsAdmin()
  const skill = selected

  type TabKey = 'basic' | 'playbook' | 'cli' | 'trigger' | 'perm' | 'logs'
  const activeTab = ref<TabKey>('basic')

  // 剧本页签仅对含 playbook 的 workflow 类技能显示
  const tabs = computed<{ key: TabKey; label: string }[]>(() => [
    { key: 'basic', label: '基本信息' },
    ...(skill.value?.playbook ? [{ key: 'playbook' as TabKey, label: '剧本' }] : []),
    { key: 'cli', label: 'CLI 绑定' },
    { key: 'trigger', label: '触发规则' },
    { key: 'perm', label: '权限控制' },
    { key: 'logs', label: '运行日志' }
  ])

  // 切换到无剧本的技能时，若当前停在剧本页签则回落到基本信息
  watch(
    () => skill.value?.id,
    () => {
      if (!tabs.value.some((t) => t.key === activeTab.value)) activeTab.value = 'basic'
    }
  )

  const risk = computed(() => (skill.value ? RISK_META[skill.value.riskLevel] : RISK_META.L0))
  const categoryLabel = computed(() => (skill.value ? CATEGORY_LABEL[skill.value.category] : ''))
</script>

<style scoped>
  .detail {
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 120px);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
    overflow: hidden;
  }

  .empty {
    padding: 40px 20px;
    text-align: center;
  }

  .empty-title {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .empty-desc {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .detail-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 16px;
    border-bottom: 1px solid var(--set-border);
  }

  .head-main {
    display: flex;
    gap: 10px;
    min-width: 0;
  }

  .head-icon {
    font-size: 22px;
  }

  .head-name {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .head-sub {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .head-side {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  .risk {
    padding: 2px 8px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 6px;
  }

  .tabs {
    display: flex;
    gap: 2px;
    padding: 0 8px;
    border-bottom: 1px solid var(--set-border);
  }

  .tab {
    padding: 10px 10px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .tab.active {
    font-weight: 600;
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .tab-body {
    flex: 1;
    padding: 16px;
    overflow-y: auto;
  }

  .detail-foot {
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    padding: 12px 16px;
    border-top: 1px solid var(--set-border);
  }

  .btn-outline,
  .btn-solid {
    display: inline-flex;
    flex: 0 1 auto;
    min-width: 0;
    gap: 6px;
    align-items: center;
    justify-content: center;
    height: 34px;
    padding: 0 11px;
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-outline {
    color: var(--set-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-primary);
  }

  .btn-outline:hover {
    background: var(--set-primary-light);
  }

  .btn-solid {
    margin-left: auto;
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-solid:disabled {
    cursor: not-allowed;
    background: var(--set-text-placeholder);
  }

  /* 开关（与表格行同款） */
  .switch {
    position: relative;
    display: inline-block;
    width: 36px;
    height: 20px;
  }

  .switch input {
    width: 0;
    height: 0;
    opacity: 0;
  }

  .slider {
    position: absolute;
    inset: 0;
    cursor: pointer;
    background: #cbd3df;
    border-radius: 999px;
    transition: 0.2s;
  }

  .slider::before {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    content: '';
    background: #fff;
    border-radius: 50%;
    transition: 0.2s;
  }

  .switch input:checked + .slider {
    background: var(--set-primary);
  }

  .switch input:checked + .slider::before {
    transform: translateX(16px);
  }

  .switch input:disabled + .slider {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
