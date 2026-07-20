<!--
  策略表格行
  策略名称（名称+标识+徽章）/ 适用范围 / 策略类型 / 状态 / 生效优先级 / 更新时间 /
  操作（编辑 | 复制 | 更多）。更多菜单含删除；内置策略不可删除（菜单内提示）。
-->
<template>
  <tr class="policy-row" @click="$emit('edit', policy.id)">
    <td class="col-name">
      <div class="name-main">
        <span class="name-text">{{ policy.name }}</span>
        <span v-if="policy.builtin" class="builtin-badge">内置</span>
      </div>
      <div class="name-sub">
        <span class="code">{{ policy.code }}</span>
        <span v-if="!policy.runtimeEnforced" class="config-only" title="当前为配置项，尚未接入运行时强制">仅配置</span>
      </div>
    </td>
    <td class="col-scope">
      <span class="scope-text" :title="scope.full">{{ scope.text }}</span>
    </td>
    <td class="col-type">{{ policy.type }}</td>
    <td class="col-status"><PolicyStatusTag :status="policy.status" /></td>
    <td class="col-priority"><PolicyPriorityTag :priority="policy.priority" /></td>
    <td class="col-updated">
      <span class="updated-text" :title="policy.updatedAt">{{ updatedText }}</span>
    </td>
    <td class="col-ops" @click.stop>
      <div class="ops">
        <button class="op-link" type="button" @click="$emit('edit', policy.id)">编辑</button>
        <span class="op-sep" aria-hidden="true">|</span>
        <button class="op-link" type="button" @click="$emit('copy', policy.id)">复制</button>
        <span class="op-sep" aria-hidden="true">|</span>
        <details ref="menuEl" class="more">
          <summary class="op-link more-btn">更多</summary>
          <div class="more-menu" :class="{ 'drop-up': dropUp }">
            <button
              v-if="!policy.builtin"
              type="button"
              class="danger"
              @click="pick('remove')"
            >
              删除
            </button>
            <span v-else class="menu-hint">内置策略不可删除</span>
          </div>
        </details>
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SecurityPolicyRule } from '../../../core/types'
  import { scopeSummary } from './securityMeta'
  import PolicyStatusTag from './PolicyStatusTag.vue'
  import PolicyPriorityTag from './PolicyPriorityTag.vue'
  import { useDismissDetails } from '../composables/useDismissDetails'

  const props = defineProps<{ policy: SecurityPolicyRule; dropUp?: boolean }>()
  const emit = defineEmits<{
    (e: 'edit', id: string): void
    (e: 'copy', id: string): void
    (e: 'remove', id: string): void
  }>()

  /** 更多菜单 <details> 引用（选完收起） */
  const menuEl = ref<HTMLDetailsElement | null>(null)
  // 点击菜单外部 / 按 Esc 时自动收起（原生 details 不含此行为，与工具表体验对齐）
  useDismissDetails(menuEl)

  /** 适用范围摘要（空域→全体成员；text 列内可见、full 供 title 展示完整列表） */
  const scope = computed(() => scopeSummary(props.policy.scope))

  /** 更新时间：本地化到分钟（YYYY-MM-DD HH:mm），解析失败回退原始串 */
  const updatedText = computed(() => {
    const d = new Date(props.policy.updatedAt)
    if (Number.isNaN(d.getTime())) return props.policy.updatedAt
    const p = (n: number): string => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  })

  /** 选中「更多」菜单项后收起并上抛 */
  function pick(action: 'remove'): void {
    if (menuEl.value) menuEl.value.open = false
    if (action === 'remove') emit('remove', props.policy.id)
  }
</script>

<style scoped>
  .policy-row {
    cursor: pointer;
    border-top: 1px solid var(--set-border);
  }

  .policy-row:hover {
    background: var(--set-hover-bg);
  }

  td {
    padding: 12px 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    vertical-align: middle;
  }

  .name-main {
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
  }

  .name-text {
    font-weight: 500;
    white-space: nowrap;
  }

  .builtin-badge {
    flex-shrink: 0;
    padding: 0 6px;
    font-size: 11px;
    line-height: 16px;
    color: var(--set-text-secondary);
    background: var(--set-hover-bg);
    border-radius: 4px;
  }

  .name-sub {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 3px;
  }

  .code {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .config-only {
    padding: 0 6px;
    font-size: 11px;
    line-height: 16px;
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
    border-radius: 4px;
  }

  /* 名称列留足宽度，容纳「名称 + 内置徽章」一行显示 */
  .col-name {
    min-width: 200px;
  }

  .col-type {
    color: var(--set-text-secondary);
    white-space: nowrap;
  }

  /* 适用范围：定宽省略，完整内容走 title */
  .col-scope {
    max-width: 180px;
  }

  .scope-text {
    display: block;
    overflow: hidden;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .col-updated {
    color: var(--set-text-secondary);
    white-space: nowrap;
  }

  .updated-text {
    font-variant-numeric: tabular-nums;
  }

  /* 操作列：不换行，保证「编辑 | 复制 | 更多」始终一行 */
  .col-ops {
    white-space: nowrap;
  }

  /* 操作列：文字链接「编辑 | 复制 | 更多」 */
  .ops {
    display: flex;
    flex-wrap: nowrap;
    gap: 8px;
    align-items: center;
  }

  .op-link {
    flex-shrink: 0;
    padding: 0;
    font-size: 13px;
    color: var(--set-primary);
    white-space: nowrap;
    cursor: pointer;
    background: transparent;
    border: none;
  }

  .op-link:hover {
    text-decoration: underline;
  }

  .op-sep {
    color: var(--set-border-strong);
  }

  /* 更多菜单（<details> 零 JS 下拉） */
  .more {
    position: relative;
  }

  .more-btn {
    list-style: none;
  }

  .more-btn::-webkit-details-marker {
    display: none;
  }

  .more-menu {
    position: absolute;
    right: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 104px;
    padding: 4px;
    margin-top: 6px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 12%);
  }

  /* 底部行：菜单改为向上弹出，避免被 .table-wrap 的 overflow 裁掉、或盖住下方分页栏 */
  .more-menu.drop-up {
    top: auto;
    bottom: 100%;
    margin-top: 0;
    margin-bottom: 6px;
    box-shadow: 0 -6px 24px rgb(0 0 0 / 12%);
  }

  .more-menu button {
    padding: 7px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .more-menu button:hover {
    background: var(--set-hover-bg);
  }

  .more-menu button.danger {
    color: var(--set-danger);
  }

  .menu-hint {
    padding: 7px 10px;
    font-size: 12px;
    color: var(--set-text-placeholder);
    white-space: nowrap;
  }

  /* 与 PolicyTable 表头降列一致：窄内容宽度隐藏「适用范围」「策略类型」「更新时间」单元格 */
  @container security-page (max-width: 1040px) {
    .col-scope,
    .col-type,
    .col-updated {
      display: none;
    }
  }
</style>
