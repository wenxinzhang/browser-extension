<!--
  详情页签 4：权限控制（只读展示）
  展示技能声明的工具/MCP/API/域名/目录/角色权限与审批开关。
  注：与全局「工具权限」「安全策略」的强制联动待那两个模块落地，本处为声明级展示。
-->
<template>
  <div class="perm">
    <div class="switches">
      <span class="sw" :class="{ on: perm.requireApproval }">
        {{ perm.requireApproval ? '需人工审批' : '无需审批' }}
      </span>
      <span class="sw" :class="{ on: perm.allowAutoExecute }">
        {{ perm.allowAutoExecute ? '允许自动执行' : '禁止自动执行' }}
      </span>
    </div>

    <PermList label="允许的工具" :items="perm.requiredToolIds" />
    <PermList label="允许的 MCP Server" :items="perm.requiredMcpServerIds" />
    <PermList label="允许的 API" :items="perm.allowedApiIds" />
    <PermList label="允许操作的域名" :items="perm.allowedDomains" />
    <PermList label="允许访问的目录" :items="perm.allowedDirectories" mono />
    <PermList label="可用角色" :items="roleLabels" />

    <p class="note">
      与全局「工具权限 / 安全策略」的强制校验将在对应模块上线后打通；当前为技能声明级展示。
    </p>
  </div>
</template>

<script setup lang="ts">
  import { computed, defineComponent, h } from 'vue'
  import type { SkillConfig } from '../../../core/types'
  import { agentLabel } from './skillMeta'

  const props = defineProps<{ skill: SkillConfig }>()
  const perm = computed(() => props.skill.permissions)
  const roleLabels = computed(() => perm.value.allowedRoles.map(agentLabel))

  /** 权限条目小列表（内联组件，减少文件数） */
  const PermList = defineComponent({
    props: { label: { type: String, required: true }, items: { type: Array as () => string[], required: true }, mono: Boolean },
    setup(p) {
      return () =>
        h('section', { class: 'block' }, [
          h('h4', { class: 'block-title' }, p.label),
          p.items.length
            ? h(
                'div',
                { class: 'chips' },
                p.items.map((it) => h('span', { class: ['chip', p.mono && 'mono'] }, it))
              )
            : h('span', { class: 'muted' }, '未授权')
        ])
    }
  })
</script>

<style scoped>
  .perm {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .switches {
    display: flex;
    gap: 8px;
  }

  .sw {
    padding: 4px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 999px;
  }

  .sw.on {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  :deep(.block-title) {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
  }

  :deep(.chips) {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  :deep(.chip) {
    padding: 2px 10px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border-radius: 6px;
  }

  :deep(.chip.mono) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  :deep(.muted) {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .note {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }
</style>
