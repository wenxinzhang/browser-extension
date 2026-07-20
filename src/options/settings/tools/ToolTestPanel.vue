<!--
  运行测试弹层（受控模拟）
  高风险(L3+)工具需勾选确认才能运行；运行只做受控模拟并记录日志，前端不执行真实系统命令。
-->
<template>
  <ToolModal :title="`运行测试 · ${tool.name}`" @close="emit('close')">
    <div class="test">
      <div v-if="tool.command" class="cmd-preview">
        <span class="k">将模拟命令</span>
        <code>{{ maskedCommand }}</code>
      </div>

      <label class="field">
        <span class="label">测试输入</span>
        <textarea v-model="input" rows="4" class="input" placeholder="输入测试参数或示例请求"></textarea>
      </label>

      <label v-if="highRisk" class="confirm-line">
        <input v-model="confirmed" type="checkbox" />
        我已了解这是 {{ tool.riskLevel }} 高风险工具，确认进行受控模拟测试。
      </label>

      <p class="note">受控模拟执行，前端不会执行真实系统命令：仅校验参数与权限并记录一条运行日志，不产生副作用。</p>

      <p v-if="hint" class="hint">{{ hint }}</p>

      <div v-if="result" class="result" :class="result.status">
        <div class="result-head">{{ resultTitle }} · {{ result.durationMs }}ms</div>
        <div class="result-body">{{ result.result }}</div>
      </div>
    </div>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">关闭</button>
      <button class="btn-primary" type="button" :disabled="!canRun || running" @click="run">
        {{ running ? '运行中…' : '运行测试' }}
      </button>
    </template>
  </ToolModal>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { ToolConfig, ToolRunLog } from '../../../core/types'
  import { maskSecrets } from '../../../core/skills/skillService'
  import { getLogs } from '../../../core/tools/toolAdmin'
  import { useToolsAdmin } from './useToolsAdmin'
  import ToolModal from './ToolModal.vue'

  const props = defineProps<{ tool: ToolConfig }>()
  const emit = defineEmits<{ close: []; done: [] }>()

  const { runTest, error } = useToolsAdmin()

  const input = ref('')
  const confirmed = ref(false)
  const running = ref(false)
  const result = ref<ToolRunLog | null>(null)
  const hint = ref<string | null>(null)

  const maskedCommand = computed(() => maskSecrets(props.tool.command ?? ''))
  const highRisk = computed(() => ['L3', 'L4', 'L5'].includes(props.tool.riskLevel))
  const canRun = computed(() => !highRisk.value || confirmed.value)

  /** 结果标题 */
  const resultTitle = computed(() => {
    if (!result.value) return ''
    if (result.value.status === 'success') return '模拟完成'
    if (result.value.status === 'rejected') return '已拒绝'
    if (result.value.status === 'awaiting') return '待处理'
    return '模拟失败'
  })

  /** 执行受控模拟测试 */
  async function run(): Promise<void> {
    hint.value = null
    // 高风险未勾选确认则拦截
    if (!canRun.value) {
      hint.value = `请先勾选确认：${props.tool.riskLevel} 高风险工具需二次确认后方可测试。`
      return
    }
    running.value = true
    error.value = null
    result.value = null
    try {
      await runTest(props.tool.id, input.value)
      // 服务层错误经 useToolsAdmin.error 暴露
      if (error.value) {
        hint.value = error.value
        return
      }
      // runTest 已落库一条日志，取最新一条展示结果
      const logs = await getLogs(props.tool.id)
      result.value = logs[0] ?? null
      emit('done')
    } finally {
      running.value = false
    }
  }
</script>

<style scoped>
  .test {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .cmd-preview {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cmd-preview .k {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .cmd-preview code {
    padding: 8px 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    word-break: break-all;
    background: var(--set-page-bg);
    border-radius: 8px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .input {
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    resize: vertical;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .confirm-line {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 13px;
    color: var(--set-danger);
  }

  .note {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }

  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--set-danger);
  }

  .result {
    padding: 10px 12px;
    border-radius: 8px;
  }

  .result.success {
    background: #e9faf0;
  }

  .result.failed,
  .result.timeout {
    background: #fdeeee;
  }

  .result.rejected {
    background: #fef0e7;
  }

  .result.awaiting,
  .result.canceled {
    background: #f1f3f6;
  }

  .result-head {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .result-body {
    margin-top: 4px;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .btn-ghost,
  .btn-primary {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:disabled {
    cursor: not-allowed;
    background: var(--set-text-placeholder);
  }
</style>
