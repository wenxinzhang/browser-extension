<!--
  详情页签：剧本内容（仅 workflow 类剧本技能，只读展示，编辑走编辑抽屉）
  展示命中相似任务时注入 Planner 的意图 / 计划步骤 / 动作要点，及命中统计。
-->
<template>
  <div class="pb">
    <div class="field-block">
      <span class="field-label">意图</span>
      <p class="field-text">{{ pb.intent || '—' }}</p>
    </div>

    <div class="field-block">
      <span class="field-label">计划步骤</span>
      <ol v-if="pb.planSteps.length" class="steps">
        <li v-for="(s, i) in pb.planSteps" :key="i">{{ s }}</li>
      </ol>
      <p v-else class="muted">—</p>
    </div>

    <div class="field-block">
      <span class="field-label">动作要点</span>
      <ul v-if="pb.actionHints.length" class="hints">
        <li v-for="(h, i) in pb.actionHints" :key="i">{{ h }}</li>
      </ul>
      <p v-else class="muted">—</p>
    </div>

    <div class="field-block">
      <span class="field-label">命中统计</span>
      <p class="field-text">
        <template v-if="pb.hitTotal > 0">成功率 {{ rate }}%（命中 {{ pb.hitTotal }} 次，成功 {{ pb.hitSuccess }} 次）</template>
        <template v-else>尚未复用</template>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SkillConfig, PlaybookBody } from '../../../core/types'

  const props = defineProps<{ skill: SkillConfig }>()
  // 调用方保证仅在 skill.playbook 存在时渲染
  const pb = computed<PlaybookBody>(() => props.skill.playbook as PlaybookBody)
  const rate = computed(() => (pb.value.hitTotal > 0 ? Math.round((pb.value.hitSuccess / pb.value.hitTotal) * 100) : 0))
</script>

<style scoped>
  .pb {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .field-block {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .field-label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .field-text {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-primary);
    word-break: break-word;
  }

  .steps,
  .hints {
    padding-left: 18px;
    margin: 0;
    font-size: 13px;
    line-height: 1.7;
    color: var(--set-text-primary);
  }

  .muted {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-placeholder);
  }
</style>
