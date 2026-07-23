<!--
  详情页签 1：基本信息（只读展示，编辑走编辑抽屉）
  分区：能力说明 / 技能描述 / CLI 命令 / 触发关键词 / 风险与权限说明 / 适用智能体 / 版本信息。
-->
<template>
  <div class="basic">
    <!-- 能力说明 -->
    <section class="sec">
      <h4 class="sec-title">能力说明</h4>
      <div v-if="skill.capabilities.length" class="chips">
        <span v-for="c in skill.capabilities" :key="c.id" class="chip cap">{{ c.name }}</span>
      </div>
      <p v-else class="muted">未绑定能力</p>
    </section>

    <!-- 技能描述 -->
    <section class="sec">
      <h4 class="sec-title">技能描述</h4>
      <p class="desc">{{ skill.description || '—' }}</p>
    </section>

    <!-- CLI 命令 -->
    <section v-if="skill.command" class="sec">
      <h4 class="sec-title">CLI 命令</h4>
      <div class="code-box">
        <code class="code">{{ skill.command }}</code>
        <button class="copy-btn" type="button" :title="copied ? '已复制' : '复制'" @click="copyCommand">
          <CheckIcon v-if="copied" :size="15" />
          <CopyIcon v-else :size="15" />
        </button>
      </div>
    </section>

    <!-- 触发关键词 -->
    <section class="sec">
      <h4 class="sec-title">触发关键词</h4>
      <div v-if="skill.triggerRules.keywords.length" class="chips">
        <span v-for="k in skill.triggerRules.keywords" :key="k" class="chip kw">{{ k }}</span>
      </div>
      <p v-else class="muted">未配置触发关键词</p>
    </section>

    <!-- 风险与权限说明 -->
    <section v-if="riskNote" class="sec">
      <h4 class="sec-title">风险与权限说明</h4>
      <p class="risk-note"><AlertTriangleIcon :size="15" class="risk-note-icon" />{{ riskNote }}</p>
    </section>

    <!-- 适用智能体 -->
    <section class="sec">
      <h4 class="sec-title">适用智能体</h4>
      <p class="agents">{{ agentText }}</p>
    </section>

    <!-- 版本信息 -->
    <section class="sec">
      <h4 class="sec-title">版本信息</h4>
      <dl class="ver-grid">
        <div class="ver-row"><dt>当前版本</dt><dd>{{ skill.version }}</dd></div>
        <div class="ver-row"><dt>更新于</dt><dd>{{ updatedAt }}</dd></div>
        <div class="ver-row"><dt>创建者</dt><dd>{{ skill.createdBy || '—' }}</dd></div>
      </dl>
    </section>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, onBeforeUnmount } from 'vue'
  import type { SkillConfig } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { agentLabel } from './skillMeta'
  import { CopyIcon, CheckIcon, AlertTriangleIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{ skill: SkillConfig }>()

  const updatedAt = computed(() => formatDateTime(props.skill.updatedAt))

  /** 适用智能体：中文标签拼接，未指定时占位 */
  const agentText = computed(() => {
    const ids = props.skill.applicableAgentIds
    return ids.length ? ids.map(agentLabel).join('、') : '未指定'
  })

  /** 风险与权限说明：高风险（L3+）或需人工确认时给出提示，否则不展示该区块 */
  const riskNote = computed<string>(() => {
    const high = ['L3', 'L4', 'L5'].includes(props.skill.riskLevel)
    if (high) return '该技能包含写入/修改本地文件等高风险操作，执行前需人工确认。'
    if (props.skill.triggerRules.requireConfirmation) return '该技能触发后需人工确认再执行。'
    return ''
  })

  // —— 复制 CLI 命令 ——
  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  /** 复制命令到剪贴板，成功后短暂切换图标为对勾 */
  async function copyCommand(): Promise<void> {
    if (!props.skill.command) return
    try {
      await navigator.clipboard.writeText(props.skill.command)
      copied.value = true
      if (copyTimer) clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied.value = false), 1500)
    } catch {
      // 剪贴板不可用（无权限/非安全上下文）时静默失败，不打断浏览
    }
  }

  // 卸载前清理复位定时器：避免 1500ms 内切换技能/关闭详情导致回调写已卸载组件的 ref
  onBeforeUnmount(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })
</script>

<style scoped>
  .basic {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .sec {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sec-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    display: inline-block;
    padding: 3px 10px;
    font-size: 12px;
    border-radius: 6px;
  }

  .chip.cap {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .chip.kw {
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
  }

  .desc {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-primary);
  }

  .code-box {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .code {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: var(--set-text-primary);
    white-space: nowrap;
  }

  .copy-btn {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .copy-btn:hover {
    color: var(--set-primary);
    border-color: var(--set-primary);
  }

  .risk-note {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 10px 12px;
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: #b45309;
    background: #fef4e6;
    border: 1px solid #fcd9a5;
    border-radius: 8px;
  }

  .risk-note-icon {
    flex-shrink: 0;
    margin-top: 2px;
  }

  .agents {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .ver-grid {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
  }

  .ver-row {
    display: flex;
    gap: 12px;
    font-size: 13px;
  }

  .ver-row dt {
    flex-shrink: 0;
    width: 64px;
    color: var(--set-text-secondary);
  }

  .ver-row dd {
    margin: 0;
    color: var(--set-text-primary);
  }

  .muted {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }
</style>
