<!--
  详情抽屉 · 调用详情页签
  按分类展示专有字段。数据缺失（如 token 用量、首 token 时间等基础设施未采集项）
  统一显示「暂未采集」，不编造数值（见开发计划决策③）。
-->
<template>
  <dl class="kv">
    <div v-for="row in rows" :key="row.label" class="kv-row">
      <dt>{{ row.label }}</dt>
      <dd :class="{ muted: row.muted }">{{ row.value }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { RunLog } from '../../../../core/types'

  const props = defineProps<{ log: RunLog }>()

  /** 未采集占位 */
  const NA = '暂未采集'

  interface Row {
    label: string
    value: string
    muted?: boolean
  }

  /** 从 metadata 取字符串（缺省返回 undefined） */
  function meta(key: string): string | undefined {
    const v = props.log.metadata?.[key]
    return v == null ? undefined : String(v)
  }

  const rows = computed<Row[]>(() => {
    const log = props.log
    switch (log.category) {
      case 'model':
        return [
          { label: '模型配置 ID', value: log.modelId ?? '-' },
          { label: '提供方', value: meta('provider') ?? '-' },
          { label: '来源', value: meta('source') ?? '-' },
          { label: '流式', value: meta('streaming') === 'true' ? '是' : '否' },
          { label: '工具调用数', value: meta('toolCallCount') ?? '0' },
          { label: 'Prompt Tokens', value: NA, muted: true },
          { label: 'Completion Tokens', value: NA, muted: true },
          { label: '首 Token 时间', value: NA, muted: true },
          { label: 'Temperature', value: NA, muted: true },
          { label: '重试次数', value: NA, muted: true }
        ]
      case 'skill':
        return [
          { label: 'Skill ID', value: log.skillId ?? '-' },
          { label: '触发方式', value: meta('trigger') ?? '-' }
        ]
      case 'tool':
        return [
          { label: '工具 ID', value: log.toolId ?? '-' },
          { label: '关联 Skill', value: log.skillId ?? '-' },
          { label: '风险级别', value: meta('riskLevel') ?? '-' }
        ]
      case 'mcp':
        return [
          { label: 'MCP Server', value: meta('server') ?? log.mcpServerId ?? '-' },
          { label: 'Server ID', value: log.mcpServerId ?? '-' },
          { label: '工具 ID', value: log.toolId ?? '-' }
        ]
      case 'memory':
        return [
          { label: '命中文件', value: (log.memoryFileIds ?? []).join(', ') || '-' },
          { label: '相似度', value: meta('similarity') ? `${(Number(meta('similarity')) * 100).toFixed(0)}%` : '-' },
          { label: '是否采用', value: meta('adopted') === 'true' ? '是' : '否' }
        ]
      case 'conversation':
        return [{ label: '会话 ID', value: log.sessionId ?? '-' }]
      case 'security':
        return [
          { label: '审批 ID', value: log.approvalId ?? '-' },
          { label: '审批人', value: NA, muted: true },
          { label: '审批时间', value: NA, muted: true }
        ]
      default:
        return [{ label: '模块', value: log.module }]
    }
  })
</script>

<style scoped>
  .kv {
    display: flex;
    flex-direction: column;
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
    width: 120px;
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

  dd.muted {
    font-style: italic;
    color: var(--set-text-placeholder);
  }
</style>
