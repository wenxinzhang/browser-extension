<!--
  编辑器·适用范围页签
  真实域（工具/Skill/MCP 多选，域名/目录标签输入）可运行时强制；
  降级域（角色/部门/用户 标签输入）标注"配置项·运行时待 RBAC 基础设施"，仅存不强制。
-->
<template>
  <div class="scope">
    <section class="block">
      <h4 class="block-title">
        真实资源范围
        <span class="badge ok">已接运行时</span>
      </h4>
      <div class="field">
        <span class="label">工具</span>
        <MultiSelect :options="options.tools" v-model="draft.scope.toolIds" placeholder="选择工具（不选=不限）" />
      </div>
      <div class="field">
        <span class="label">技能 Skill</span>
        <MultiSelect :options="options.skills" v-model="draft.scope.skillIds" placeholder="选择技能" />
      </div>
      <div class="field">
        <span class="label">MCP Server</span>
        <MultiSelect :options="options.mcpServers" v-model="draft.scope.mcpServerIds" placeholder="选择 MCP Server" />
      </div>
      <div class="field">
        <span class="label">域名白名单</span>
        <TagInput v-model="draft.scope.domains" placeholder="输入域名后回车，如 example.com" />
      </div>
      <div class="field">
        <span class="label">目录白名单</span>
        <TagInput v-model="draft.scope.directories" placeholder="输入目录后回车，如 /workspace" />
      </div>
    </section>

    <section class="block">
      <h4 class="block-title">
        组织范围
        <span class="badge warn">配置项 · 运行时待 RBAC</span>
      </h4>
      <p class="block-hint">本项目为单用户扩展，暂无角色/部门/用户体系，以下为配置录入，运行时暂不强制。</p>
      <div class="field">
        <span class="label">角色</span>
        <TagInput v-model="draft.scope.roleIds" placeholder="输入角色名后回车" />
      </div>
      <div class="field">
        <span class="label">部门</span>
        <TagInput v-model="draft.scope.departmentIds" placeholder="输入部门名后回车" />
      </div>
      <div class="field">
        <span class="label">用户</span>
        <TagInput v-model="draft.scope.userIds" placeholder="输入用户标识后回车" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
  import type { SecurityPolicyRule } from '../../../../core/types'
  import type { ScopeOptions } from './scopeOptions'
  import MultiSelect from './MultiSelect.vue'
  import TagInput from './TagInput.vue'

  defineProps<{ draft: SecurityPolicyRule; options: ScopeOptions }>()
</script>

<style scoped>
  .scope {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .block {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .block-title {
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .block-hint {
    margin: 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .badge {
    padding: 1px 8px;
    font-size: 11px;
    font-weight: 500;
    border-radius: 10px;
  }

  .badge.ok {
    color: #16a34a;
    background: rgba(22, 163, 74, 0.12);
  }

  .badge.warn {
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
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
</style>
