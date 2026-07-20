<!--
  详情抽屉 · 基本信息页签
  展示日志的通用字段：时间 / 智能体 / 类型 / 模块 / 级别 / 状态 / 耗时 / 各类 ID。
-->
<template>
  <dl class="kv">
    <div class="kv-row">
      <dt>日志 ID</dt>
      <dd class="mono">{{ log.id }}</dd>
    </div>
    <div class="kv-row">
      <dt>开始时间</dt>
      <dd>{{ formatDateTime(log.startedAt) }}</dd>
    </div>
    <div v-if="log.endedAt" class="kv-row">
      <dt>结束时间</dt>
      <dd>{{ formatDateTime(log.endedAt) }}</dd>
    </div>
    <div class="kv-row">
      <dt>耗时</dt>
      <dd>{{ formatDuration(log.duration) }}</dd>
    </div>
    <div class="kv-row">
      <dt>类型</dt>
      <dd><LogTypeTag :category="log.category" /></dd>
    </div>
    <div class="kv-row">
      <dt>状态</dt>
      <dd><LogStatusTag :status="log.status" /></dd>
    </div>
    <div class="kv-row">
      <dt>级别</dt>
      <dd>{{ LEVEL_LABEL[log.level] ?? log.level }}</dd>
    </div>
    <div class="kv-row">
      <dt>模块</dt>
      <dd>{{ log.module }}</dd>
    </div>
    <div v-if="log.agentName || log.agentId" class="kv-row">
      <dt>智能体</dt>
      <dd>{{ log.agentName || log.agentId }}</dd>
    </div>
    <div v-if="log.sessionId" class="kv-row">
      <dt>会话 ID</dt>
      <dd class="mono">{{ log.sessionId }}</dd>
    </div>
    <div v-if="log.requestId" class="kv-row">
      <dt>请求 ID</dt>
      <dd class="mono">{{ log.requestId }}</dd>
    </div>
    <div v-if="log.projectId" class="kv-row">
      <dt>项目</dt>
      <dd>{{ log.projectId }}</dd>
    </div>
    <div class="kv-row">
      <dt>来源</dt>
      <dd>{{ log.source === 'logged' ? '实时埋点' : '聚合映射' }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
  import type { RunLog } from '../../../../core/types'
  import { formatDateTime } from '../../../../core/util/time'
  import { formatDuration, LEVEL_LABEL } from '../logMeta'
  import LogTypeTag from '../LogTypeTag.vue'
  import LogStatusTag from '../LogStatusTag.vue'

  defineProps<{ log: RunLog }>()
</script>

<style scoped>
  .kv {
    display: flex;
    flex-direction: column;
    gap: 0;
    margin: 0;
  }

  .kv-row {
    display: flex;
    gap: 16px;
    padding: 10px 0;
    border-bottom: 1px solid var(--set-border);
  }

  .kv-row:last-child {
    border-bottom: none;
  }

  dt {
    flex-shrink: 0;
    width: 88px;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  dd {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
    word-break: break-all;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
  }
</style>
