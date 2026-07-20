<!--
  详情页签 3：触发规则（只读展示）
-->
<template>
  <div class="trigger">
    <section class="block">
      <h4 class="block-title">触发关键词</h4>
      <div v-if="rule.keywords.length" class="chips">
        <span v-for="k in rule.keywords" :key="k" class="chip">{{ k }}</span>
      </div>
      <span v-else class="muted">未配置</span>
    </section>

    <section v-if="rule.excludedKeywords.length" class="block">
      <h4 class="block-title">排除关键词</h4>
      <div class="chips">
        <span v-for="k in rule.excludedKeywords" :key="k" class="chip excl">{{ k }}</span>
      </div>
    </section>

    <section v-if="rule.regexPatterns.length" class="block">
      <h4 class="block-title">正则规则</h4>
      <pre v-for="(r, i) in rule.regexPatterns" :key="i" class="code">{{ r }}</pre>
    </section>

    <div class="meta-grid">
      <div><span class="k">意图类型</span><span class="v">{{ rule.intentType || '—' }}</span></div>
      <div><span class="k">优先级</span><span class="v">{{ rule.priority }}</span></div>
      <div><span class="k">自动触发</span><span class="v">{{ rule.autoTrigger ? '是' : '否' }}</span></div>
      <div><span class="k">触发前确认</span><span class="v">{{ rule.requireConfirmation ? '需要' : '不需要' }}</span></div>
      <div v-if="rule.confidenceThreshold !== undefined">
        <span class="k">判定阈值</span><span class="v">{{ rule.confidenceThreshold }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SkillConfig } from '../../../core/types'

  const props = defineProps<{ skill: SkillConfig }>()
  const rule = computed(() => props.skill.triggerRules)
</script>

<style scoped>
  .trigger {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .block-title {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    padding: 2px 10px;
    font-size: 12px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 999px;
  }

  .chip.excl {
    color: var(--set-danger);
    background: #fdeeee;
  }

  .code {
    padding: 8px 10px;
    margin: 0 0 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 16px;
  }

  .meta-grid > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .k {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .v {
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .muted {
    font-size: 13px;
    color: var(--set-text-secondary);
  }
</style>
