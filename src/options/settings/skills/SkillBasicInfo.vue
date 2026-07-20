<!--
  详情页签 1：基本信息（只读展示，编辑走编辑抽屉）
-->
<template>
  <dl class="info-grid">
    <div class="row"><dt>技能名称</dt><dd>{{ skill.name }}</dd></div>
    <div class="row"><dt>技能标识</dt><dd class="mono">{{ skill.code }}</dd></div>
    <div class="row"><dt>分类</dt><dd>{{ categoryLabel }}</dd></div>
    <div class="row"><dt>版本</dt><dd>{{ skill.version }}</dd></div>
    <div class="row"><dt>风险等级</dt>
      <dd><span class="risk" :style="{ color: risk.color, background: risk.bg }">{{ risk.label }}</span></dd>
    </div>
    <div class="row"><dt>适用智能体</dt>
      <dd>
        <span v-for="a in skill.applicableAgentIds" :key="a" class="chip">{{ agentLabel(a) }}</span>
        <span v-if="!skill.applicableAgentIds.length" class="muted">未指定</span>
      </dd>
    </div>
    <div class="row"><dt>超时</dt><dd>{{ skill.timeout }} 秒</dd></div>
    <div class="row"><dt>失败重试</dt><dd>{{ skill.retryCount }} 次</dd></div>
    <div class="row full"><dt>描述</dt><dd>{{ skill.description || '—' }}</dd></div>
    <div class="row"><dt>创建</dt><dd class="muted">{{ createdAt }}</dd></div>
    <div class="row"><dt>更新</dt><dd class="muted">{{ updatedAt }}</dd></div>
  </dl>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SkillConfig } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { RISK_META, CATEGORY_LABEL, agentLabel } from './skillMeta'

  const props = defineProps<{ skill: SkillConfig }>()
  const risk = computed(() => RISK_META[props.skill.riskLevel])
  const categoryLabel = computed(() => CATEGORY_LABEL[props.skill.category])
  const createdAt = computed(() => formatDateTime(props.skill.createdAt))
  const updatedAt = computed(() => formatDateTime(props.skill.updatedAt))
</script>

<style scoped>
  .info-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px 16px;
    margin: 0;
  }

  .row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .row.full {
    grid-column: 1 / -1;
  }

  dt {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  dd {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
    word-break: break-word;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .risk {
    padding: 2px 8px;
    font-weight: 600;
    border-radius: 6px;
  }

  .chip {
    display: inline-block;
    padding: 1px 8px;
    margin: 0 4px 4px 0;
    font-size: 12px;
    background: var(--set-page-bg);
    border-radius: 6px;
  }

  .muted {
    color: var(--set-text-secondary);
  }
</style>
