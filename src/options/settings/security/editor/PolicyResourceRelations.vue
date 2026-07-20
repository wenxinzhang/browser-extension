<!--
  编辑器·关联资源页签
  聚合展示该策略适用范围内的真实资源（工具/Skill/MCP，解析为名称）与配置项（域名/目录/角色等）。
  纯只读视图，帮助用户确认策略覆盖面。
-->
<template>
  <div class="relations">
    <section v-for="g in groups" :key="g.key" class="group">
      <h4 class="group-title">
        <component :is="g.icon" :size="15" />
        {{ g.label }}
        <span class="count">{{ g.items.length }}</span>
        <span v-if="!g.enforced" class="badge warn">配置项</span>
      </h4>
      <div v-if="g.items.length === 0" class="empty">未设置，视为不限制</div>
      <div v-else class="chips">
        <span v-for="(it, i) in g.items" :key="i" class="chip">{{ it }}</span>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
  import { computed, type Component } from 'vue'
  import type { SecurityPolicyRule } from '../../../../core/types'
  import type { ScopeOptions } from './scopeOptions'
  import { WrenchIcon, SparkIcon, ServerIcon, LinkIcon, FolderIcon, LockIcon } from '../../../../sidepanel/ui/icons'

  const props = defineProps<{ draft: SecurityPolicyRule; options: ScopeOptions }>()

  /** id → 名称解析（找不到回退 id，兼容已删除资源） */
  function resolve(ids: string[], opts: { id: string; name: string }[]): string[] {
    return ids.map((id) => opts.find((o) => o.id === id)?.name ?? id)
  }

  /** 分组定义（真实域 enforced=true；配置域 false） */
  const groups = computed<{ key: string; label: string; icon: Component; enforced: boolean; items: string[] }[]>(
    () => {
      const s = props.draft.scope
      return [
        { key: 'tools', label: '工具', icon: WrenchIcon, enforced: true, items: resolve(s.toolIds, props.options.tools) },
        { key: 'skills', label: '技能', icon: SparkIcon, enforced: true, items: resolve(s.skillIds, props.options.skills) },
        { key: 'mcp', label: 'MCP Server', icon: ServerIcon, enforced: true, items: resolve(s.mcpServerIds, props.options.mcpServers) },
        { key: 'domains', label: '域名', icon: LinkIcon, enforced: true, items: s.domains },
        { key: 'dirs', label: '目录', icon: FolderIcon, enforced: true, items: s.directories },
        { key: 'roles', label: '角色 / 部门 / 用户', icon: LockIcon, enforced: false, items: [...s.roleIds, ...s.departmentIds, ...s.userIds] }
      ]
    }
  )
</script>

<style scoped>
  .relations {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .group-title {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .count {
    min-width: 18px;
    padding: 0 6px;
    font-size: 11px;
    color: var(--set-text-secondary);
    text-align: center;
    background: var(--set-hover-bg);
    border-radius: 9px;
  }

  .badge.warn {
    padding: 1px 8px;
    font-size: 11px;
    font-weight: 500;
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
    border-radius: 10px;
  }

  .empty {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-hover-bg);
    border-radius: 6px;
  }
</style>
