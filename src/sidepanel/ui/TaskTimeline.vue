<!--
  任务执行过程视图
  展示任务目标、步骤过程（按序）、控制条（暂停/继续/停止）、危险动作确认与最终结果。
-->
<template>
  <div class="task">
    <div class="task-head">
      <div class="task-title">
        <span class="task-badge" :class="`badge-${task.status}`">{{ statusLabel }}</span>
        <span class="task-prompt">{{ task.prompt }}</span>
      </div>
      <button v-if="!running" class="task-back" type="button" @click="emit('back')">返回对话</button>
    </div>

    <div ref="listEl" class="task-steps">
      <!-- 参考剧本：命中并注入 Planner 的已验证经验（任务级，规划阶段起就展示） -->
      <div v-if="playbookHits.length" class="task-playbooks" role="note">
        <span class="pb-label">📘 参考剧本</span>
        <span v-for="h in playbookHits" :key="h.id" class="pb-chip" :title="h.name">
          <span class="pb-icon">{{ h.icon }}</span>{{ h.name }}
        </span>
      </div>

      <p v-if="steps.length === 0" class="task-empty">正在规划…</p>
      <StepCard v-for="s in steps" :key="s.id" :step="s" />

      <p v-if="task.status === 'done'" class="task-result">
        <strong>任务结果：</strong>{{ task.result }}
      </p>
      <p v-else-if="task.status === 'failed'" class="task-result is-error">
        <strong>任务未完成：</strong>{{ task.result }}
      </p>
    </div>

    <!-- 危险动作确认 -->
    <div v-if="pendingConfirm" class="task-confirm">
      <p class="confirm-text">{{ pendingConfirm.reason }}，请确认后继续。</p>
      <div class="confirm-actions">
        <button class="btn-danger" type="button" @click="emit('confirm', true)">确认执行</button>
        <button class="btn-plain" type="button" @click="emit('confirm', false)">取消</button>
      </div>
    </div>

    <!-- 控制条 -->
    <div v-if="running" class="task-controls">
      <button v-if="!paused" class="btn-plain" type="button" @click="emit('pause')">暂停</button>
      <button v-else class="btn-primary" type="button" @click="emit('resume')">继续</button>
      <button class="btn-plain" type="button" @click="emit('stop')">停止</button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue'
  import type { AgentAction, AgentStep, PlaybookHit, Task } from '../../core/types'
  import StepCard from './StepCard.vue'

  const props = defineProps<{
    task: Task
    steps: AgentStep[]
    playbookHits: PlaybookHit[]
    running: boolean
    paused: boolean
    pendingConfirm: { action: AgentAction; reason: string } | null
  }>()

  const emit = defineEmits<{
    pause: []
    resume: []
    stop: []
    back: []
    confirm: [ok: boolean]
  }>()

  const listEl = ref<HTMLElement | null>(null)

  /** 任务状态中文名 */
  const statusLabel = computed(() => {
    const map = { running: '执行中', paused: '已暂停', done: '已完成', failed: '已失败' }
    return map[props.task.status]
  })

  /** 步骤增加时自动滚动到最新 */
  watch(
    () => props.steps.length,
    async () => {
      await nextTick()
      if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
    }
  )
</script>

<style scoped>
  .task {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .task-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--ag-border);
  }

  .task-title {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .task-badge {
    padding: 1px 8px;
    font-size: 11px;
    font-weight: 700;
    color: #fff;
    border-radius: 999px;
  }

  .badge-running {
    background: var(--ag-primary);
  }

  .badge-paused {
    background: #f5a623;
  }

  .badge-done {
    background: #46a758;
  }

  .badge-failed {
    background: #e5484d;
  }

  .task-prompt {
    font-size: 13px;
    font-weight: 600;
    color: var(--ag-text-primary);
  }

  .task-back {
    flex-shrink: 0;
    padding: 3px 8px;
    font-size: 12px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .task-back:hover {
    color: var(--ag-primary);
    background: var(--ag-primary-light);
  }

  .task-steps {
    flex: 1;
    min-height: 0;
    padding: 12px;
    overflow-y: auto;
  }

  .task-empty {
    font-size: 13px;
    color: var(--ag-text-secondary);
    text-align: center;
  }

  /* 参考剧本横条：命中的已验证经验，标签 + 若干剧本 chip */
  .task-playbooks {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 8px 10px;
    margin-bottom: 10px;
    background: var(--ag-primary-light);
    border: 1px solid var(--ag-border);
    border-radius: var(--ag-radius-card);
  }

  .pb-label {
    font-size: 11px;
    font-weight: 700;
    color: var(--ag-primary);
  }

  .pb-chip {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    max-width: 100%;
    padding: 2px 8px;
    overflow: hidden;
    font-size: 11px;
    color: var(--ag-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: 999px;
  }

  .pb-icon {
    flex-shrink: 0;
    font-size: 12px;
  }

  .task-result {
    padding: 10px 12px;
    margin-top: 4px;
    font-size: 13px;
    line-height: 1.6;
    color: var(--ag-text-primary);
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border);
    border-radius: var(--ag-radius-card);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .task-result.is-error {
    color: #e5484d;
  }

  .task-confirm {
    padding: 10px 12px;
    background: #fff8e6;
    border-top: 1px solid #f5d78e;
  }

  .confirm-text {
    margin: 0 0 8px;
    font-size: 12px;
    color: #8a6d00;
  }

  .confirm-actions,
  .task-controls {
    display: flex;
    gap: 8px;
  }

  .task-controls {
    padding: 10px 12px;
    border-top: 1px solid var(--ag-border);
  }

  .btn-primary,
  .btn-danger,
  .btn-plain {
    padding: 6px 14px;
    font-size: 12px;
    cursor: pointer;
    border: none;
    border-radius: 8px;
  }

  .btn-primary {
    color: #fff;
    background: var(--ag-primary);
  }

  .btn-danger {
    color: #fff;
    background: #e5484d;
  }

  .btn-plain {
    color: var(--ag-text-secondary);
    background: var(--ag-page-bg);
    border: 1px solid var(--ag-border-strong);
  }

  .btn-plain:hover {
    color: var(--ag-primary);
  }
</style>
