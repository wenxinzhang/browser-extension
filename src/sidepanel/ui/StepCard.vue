<!--
  单个执行步骤卡片
  展示某一步的所属智能体、思考、执行的动作与结果、状态。
-->
<template>
  <div class="step" :class="`step-${step.status}`">
    <div class="step-head">
      <span class="step-agent" :class="`agent-${step.agent}`">{{ agentLabel }}</span>
      <span class="step-status">{{ statusLabel }}</span>
    </div>

    <div v-if="step.thinking" class="step-think">{{ step.thinking }}</div>

    <div v-if="step.action" class="step-action">
      <span class="action-name">{{ step.action.name }}</span>
      <span v-if="actionParams" class="action-params">{{ actionParams }}</span>
    </div>

    <div v-if="step.result" class="step-result" :class="{ 'is-error': step.status === 'error' }">
      {{ step.result }}
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { AgentStep } from '../../core/types'

  const props = defineProps<{ step: AgentStep }>()

  /** 智能体中文名 */
  const agentLabel = computed(() => {
    const map = { planner: '规划', navigator: '执行', validator: '校验' }
    return map[props.step.agent]
  })

  /** 状态中文名 */
  const statusLabel = computed(() => {
    const map = { running: '进行中', success: '成功', error: '失败' }
    return map[props.step.status]
  })

  /** 动作参数的紧凑展示（隐藏冗长内容） */
  const actionParams = computed(() => {
    if (!props.step.action) return ''
    const entries = Object.entries(props.step.action.params)
    if (entries.length === 0) return ''
    return entries.map(([k, v]) => `${k}=${String(v).slice(0, 40)}`).join(', ')
  })
</script>

<style scoped>
  .step {
    padding: 8px 10px;
    margin-bottom: 8px;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border);
    border-left: 3px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
  }

  .step-running {
    border-left-color: var(--ag-primary);
  }

  .step-error {
    border-left-color: #e5484d;
  }

  .step-success {
    border-left-color: #46a758;
  }

  .step-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }

  .step-agent {
    padding: 1px 8px;
    font-size: 11px;
    font-weight: 700;
    color: #fff;
    border-radius: 999px;
  }

  .agent-planner {
    background: #8e4ec6;
  }

  .agent-navigator {
    background: var(--ag-primary);
  }

  .agent-validator {
    background: #46a758;
  }

  .step-status {
    font-size: 11px;
    color: var(--ag-text-secondary);
  }

  .step-think {
    font-size: 12px;
    line-height: 1.5;
    color: var(--ag-text-primary);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .step-action {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: baseline;
    margin-top: 6px;
  }

  .action-name {
    padding: 1px 6px;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 11px;
    color: var(--ag-primary);
    background: var(--ag-primary-light);
    border-radius: 4px;
  }

  .action-params {
    font-size: 11px;
    color: var(--ag-text-secondary);
    word-break: break-all;
  }

  .step-result {
    padding: 6px 8px;
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--ag-text-secondary);
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--ag-page-bg);
    border-radius: var(--ag-radius-input);
  }

  .step-result.is-error {
    color: #e5484d;
  }
</style>
