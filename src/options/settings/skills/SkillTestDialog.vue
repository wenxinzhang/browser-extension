<!--
  运行测试弹层（受控模拟）
  高风险(L3+)技能需勾选确认才能运行；运行只做受控模拟并记录日志，不真实执行命令。
-->
<template>
  <SkillModal :title="`运行测试 · ${skill.name}`" @close="emit('close')">
    <div class="test">
      <div v-if="skill.command" class="cmd-preview">
        <span class="k">将模拟命令</span>
        <code>{{ maskedCommand }}</code>
      </div>

      <label class="field">
        <span class="label">测试输入</span>
        <textarea v-model="input" rows="4" class="input" placeholder="输入测试参数或示例请求"></textarea>
      </label>

      <label v-if="highRisk" class="confirm-line">
        <input v-model="confirmed" type="checkbox" />
        我已了解这是 {{ skill.riskLevel }} 高风险技能，确认进行受控模拟测试。
      </label>

      <p class="note">受控模拟：仅校验参数与权限并记录一条运行日志，不会真实执行命令或产生副作用。</p>

      <div v-if="result" class="result" :class="result.status">
        <div class="result-head">{{ result.status === 'success' ? '模拟完成' : '模拟失败' }} · {{ result.durationMs }}ms</div>
        <div class="result-body">{{ result.result }}</div>
      </div>
    </div>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">关闭</button>
      <button class="btn-primary" type="button" :disabled="!canRun || running" @click="run">
        {{ running ? '运行中…' : '运行测试' }}
      </button>
    </template>
  </SkillModal>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SkillConfig, SkillRunLog } from '../../../core/types'
  import { runTest, maskSecrets } from '../../../core/skills/skillService'
  import SkillModal from './SkillModal.vue'

  const props = defineProps<{ skill: SkillConfig }>()
  const emit = defineEmits<{ close: []; done: [] }>()

  const input = ref('')
  const confirmed = ref(false)
  const running = ref(false)
  const result = ref<SkillRunLog | null>(null)

  const maskedCommand = computed(() => maskSecrets(props.skill.command ?? ''))
  const highRisk = computed(() =>
    ['L3', 'L4', 'L5'].includes(props.skill.riskLevel)
  )
  const canRun = computed(() => !highRisk.value || confirmed.value)

  /** 执行受控模拟测试 */
  async function run(): Promise<void> {
    if (!canRun.value) return
    running.value = true
    try {
      result.value = await runTest(props.skill.id, input.value)
      emit('done')
    } catch (e) {
      result.value = {
        id: 'local-err',
        skillId: props.skill.id,
        ranAt: Date.now(),
        agent: 'planner',
        trigger: '手动测试',
        inputSummary: '',
        result: (e as Error)?.message ?? '测试失败',
        status: 'failed',
        durationMs: 0
      }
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

  .result {
    padding: 10px 12px;
    border-radius: 8px;
  }

  .result.success {
    background: #e9faf0;
  }

  .result.failed {
    background: #fdeeee;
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
