<!--
  详情页签 2：CLI 绑定（只读展示，命令脱敏，前端绝不执行）
-->
<template>
  <div class="cli">
    <div v-if="!skill.command && !skill.capabilities.length" class="muted empty">该技能未绑定 CLI 或能力。</div>

    <template v-else>
      <section v-if="skill.command" class="block">
        <h4 class="block-title">执行命令</h4>
        <pre class="code">{{ maskedCommand }}</pre>
        <p v-if="danger.length" class="danger-note">
          ⚠ 检测到高危命令特征，已限制自动执行，运行需人工确认。
        </p>
        <p class="hint">命令仅作展示与受控测试，前端不会真实执行。</p>
      </section>

      <section v-if="skill.workDirectory" class="block">
        <h4 class="block-title">工作目录</h4>
        <pre class="code">{{ skill.workDirectory }}</pre>
      </section>

      <section v-if="skill.capabilities.length" class="block">
        <h4 class="block-title">绑定能力</h4>
        <ul class="cap-list">
          <li v-for="c in skill.capabilities" :key="c.id">
            <span class="cap-type">{{ capLabel(c.type) }}</span>
            <span class="cap-name">{{ c.name }}</span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { SkillConfig, SkillCapability } from '../../../core/types'
  import { scanDangerousCommand, maskSecrets } from '../../../core/skills/skillService'
  import { CAPABILITY_TYPE_LABEL } from './skillMeta'

  const props = defineProps<{ skill: SkillConfig }>()

  const maskedCommand = computed(() => maskSecrets(props.skill.command ?? ''))
  const danger = computed(() => scanDangerousCommand(props.skill.command))

  function capLabel(t: SkillCapability['type']): string {
    return CAPABILITY_TYPE_LABEL[t]
  }
</script>

<style scoped>
  .cli {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .block-title {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
  }

  .code {
    padding: 10px 12px;
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: var(--set-text-primary);
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .danger-note {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--set-danger);
  }

  .hint {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .cap-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .cap-list li {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }

  .cap-type {
    padding: 1px 8px;
    font-size: 11px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 6px;
  }

  .muted {
    color: var(--set-text-secondary);
  }

  .empty {
    font-size: 13px;
  }
</style>
