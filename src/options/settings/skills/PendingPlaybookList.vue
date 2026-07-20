<!--
  待确认剧本列表
  标题 + 数量徽标；逐条展示成功任务自动捕获的剧本草稿（意图/计划步骤/触发词），
  支持「启用为技能」或「忽略」。无待确认时整块不渲染。
-->
<template>
  <div v-if="pending.length" class="pending-card">
    <div class="card-head">
      <span class="head-title">待确认剧本</span>
      <span class="badge">{{ pending.length }}</span>
    </div>
    <p class="card-desc">成功任务自动沉淀的可复用剧本。启用后，遇到相似任务将作为“已验证经验”注入规划，减少试错。</p>
    <ul class="pending-ul">
      <li v-for="p in pending" :key="p.id" class="pending-item">
        <div class="item-main">
          <!-- 预览成「启用后技能」的样子：图标+名称 / 分类 / 风险 / 命中，与技能列表表达一致 -->
          <div class="item-head">
            <span class="item-icon">🎬</span>
            <span class="item-name">{{ p.intent }}</span>
            <span class="chip chip-cat">{{ CATEGORY_LABEL.workflow }}</span>
            <span class="chip chip-risk" :style="{ color: risk.color, background: risk.bg }">{{ risk.label }}</span>
            <span v-if="(p.hitCount ?? 1) >= 2" class="chip chip-hit" title="同类任务累计成功次数，达阈值将自动启用">
              命中 {{ p.hitCount }} 次
            </span>
          </div>

          <div class="field-block">
            <span class="field-label">计划步骤</span>
            <ol class="item-steps">
              <li v-for="(s, i) in p.planSteps" :key="i">{{ s }}</li>
            </ol>
          </div>

          <div v-if="p.actionHints.length" class="field-block">
            <span class="field-label">动作要点</span>
            <div class="item-hints">{{ p.actionHints.join('；') }}</div>
          </div>

          <div v-if="p.keywords.length" class="field-block">
            <span class="field-label">触发关键词</span>
            <div class="item-kw">
              <span v-for="k in p.keywords" :key="k" class="kw-chip">{{ k }}</span>
            </div>
          </div>
        </div>
        <div class="item-actions">
          <button class="btn-primary" type="button" :disabled="busyId === p.id" @click="onEnable(p.id)">
            启用为技能
          </button>
          <button class="btn-ghost" type="button" :disabled="busyId === p.id" @click="onIgnore(p.id)">
            忽略
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { usePendingPlaybooks } from './usePendingPlaybooks'
  import { CATEGORY_LABEL, RISK_META } from './skillMeta'

  const emit = defineEmits<{ (e: 'enabled', name: string): void; (e: 'ignored'): void }>()
  const { pending, enable, ignore } = usePendingPlaybooks()

  // 剧本转正固定为 workflow 类 / L0 风险（见 promote.ts toSkillPatch），预览按此展示
  const risk = RISK_META.L0

  /** 正在处理的条目 ID（防重复点击） */
  const busyId = ref<string | null>(null)

  /** 启用为技能 */
  async function onEnable(id: string): Promise<void> {
    if (busyId.value) return
    busyId.value = id
    try {
      const created = await enable(id)
      if (created) emit('enabled', created.name)
    } finally {
      busyId.value = null
    }
  }

  /** 忽略 */
  async function onIgnore(id: string): Promise<void> {
    if (busyId.value) return
    busyId.value = id
    try {
      await ignore(id)
      emit('ignored')
    } finally {
      busyId.value = null
    }
  }
</script>

<style scoped>
  .pending-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .card-head {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .head-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    font-size: 12px;
    color: #fff;
    background: var(--set-primary);
    border-radius: 10px;
  }

  .card-desc {
    margin: 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .pending-ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .pending-item {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 12px;
    background: var(--set-bg, #fafafa);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .item-main {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  /* 头部：图标 + 名称 + 分类/风险/命中 chip，模拟启用后的技能条目 */
  .item-head {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .item-icon {
    font-size: 15px;
  }

  .item-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .chip {
    padding: 1px 8px;
    font-size: 11px;
    font-weight: 500;
    border-radius: 10px;
  }

  .chip-cat {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
  }

  .chip-hit {
    color: #b25e00;
    background: #fff3e0;
    border: 1px solid #ffd8a8;
  }

  /* 字段块：标签 + 内容，呼应技能编辑器的字段结构 */
  .field-block {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .field-label {
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .item-steps {
    padding-left: 18px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
  }

  .item-hints {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .item-kw {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .kw-chip {
    padding: 1px 8px;
    font-size: 11px;
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .item-actions {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 6px;
  }

  .btn-primary,
  .btn-ghost {
    height: 30px;
    padding: 0 12px;
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
    border-radius: 6px;
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-primary:disabled,
  .btn-ghost:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
