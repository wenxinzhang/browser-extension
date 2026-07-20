<!--
  技能表格单行
  展示 名称/类型/绑定能力/版本/最近运行；操作列含启停开关与更多菜单。
  行点击选中（触发详情）；操作列点击不冒泡到选中。
-->
<template>
  <tr class="skill-row" :class="{ selected }" @click="emit('select', skill.id)">
    <td class="col-name">
      <div class="name-cell">
        <span class="row-icon">{{ skill.icon }}</span>
        <span class="name-text">
          <span class="name-main">{{ skill.name }}</span>
          <span class="name-code">{{ skill.code }}</span>
        </span>
        <span v-if="skill.builtin" class="builtin-badge">内置</span>
      </div>
    </td>
    <td class="col-type">{{ categoryLabel }}</td>
    <td class="col-caps">
      <span v-for="c in skill.capabilities" :key="c.id" class="cap-chip">{{ capLabel(c.type) }}</span>
      <span v-if="!skill.capabilities.length" class="muted">—</span>
    </td>
    <td class="col-version muted">{{ skill.version }}</td>
    <td class="col-run muted">{{ lastRun }}</td>
    <td class="col-ops" @click.stop>
      <div class="ops">
        <label class="switch" :title="skill.enabled ? '点击停用' : '点击启用'">
          <input
            type="checkbox"
            :checked="skill.enabled"
            :disabled="skill.builtin"
            @change="emit('toggle', skill.id, ($event.target as HTMLInputElement).checked)"
          />
          <span class="slider"></span>
        </label>
        <details v-if="!skill.builtin" ref="menuEl" name="skill-row-menu" class="more">
          <summary class="more-btn" aria-label="更多操作"><MoreIcon :size="16" /></summary>
          <div class="more-menu" :class="{ 'drop-up': dropUp }">
            <button type="button" @click="pick('edit')">编辑</button>
            <button type="button" class="danger" @click="pick('delete')">删除</button>
          </div>
        </details>
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SkillConfig, SkillCapability } from '../../../core/types'
  import { formatRelative } from '../../../core/util/time'
  import { CATEGORY_LABEL, CAPABILITY_TYPE_LABEL } from './skillMeta'
  import { MoreIcon } from '../../../sidepanel/ui/icons'
  import { useDismissDetails } from '../composables/useDismissDetails'

  const props = defineProps<{ skill: SkillConfig; selected: boolean; dropUp?: boolean }>()
  const emit = defineEmits<{
    select: [id: string]
    toggle: [id: string, enabled: boolean]
    edit: [id: string]
    delete: [id: string]
  }>()

  /** 更多菜单 <details> 引用（选完收起） */
  const menuEl = ref<HTMLDetailsElement | null>(null)
  // 点击菜单外部 / 按 Esc 时自动收起（原生 details 不含此行为）
  useDismissDetails(menuEl)

  /** 选择更多菜单项后收起并上抛 */
  function pick(action: 'edit' | 'delete'): void {
    if (menuEl.value) menuEl.value.open = false
    if (action === 'edit') emit('edit', props.skill.id)
    else emit('delete', props.skill.id)
  }

  const categoryLabel = computed(() => CATEGORY_LABEL[props.skill.category])
  const lastRun = computed(() => formatRelative(props.skill.lastRunAt))

  /** 能力类型标签 */
  function capLabel(t: SkillCapability['type']): string {
    return CAPABILITY_TYPE_LABEL[t]
  }
</script>

<style scoped>
  .skill-row {
    cursor: pointer;
    border-bottom: 1px solid var(--set-border);
  }

  .skill-row:hover {
    background: var(--set-hover-bg);
  }

  .skill-row.selected {
    background: var(--set-primary-light);
  }

  .skill-row td {
    padding: 10px 12px;
    font-size: 13px;
    color: var(--set-text-primary);
    vertical-align: middle;
  }

  /* 名称单元格：flex 布局放在内层 div，td 本身保持 table-cell，
     table-layout:fixed 才能按列宽约束它、名称过长走省略号而非撑破列 */
  .name-cell {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .row-icon {
    flex-shrink: 0;
    font-size: 16px;
  }

  .name-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name-main {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name-code {
    overflow: hidden;
    font-size: 11px;
    color: var(--set-text-placeholder);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .builtin-badge {
    flex-shrink: 0;
    padding: 1px 6px;
    font-size: 10px;
    white-space: nowrap;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 999px;
  }

  /* 类型/版本/最近运行：单行省略，绝不逐字竖排换行 */
  .col-type,
  .col-version,
  .col-run {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 绑定能力：多标签在列内自动折行，但单个标签不被拦腰断字 */
  .col-caps {
    white-space: normal;
  }

  .cap-chip {
    display: inline-block;
    padding: 1px 7px;
    margin: 1px 4px 1px 0;
    font-size: 11px;
    white-space: nowrap;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 6px;
  }

  .muted {
    color: var(--set-text-secondary);
  }

  .col-ops {
    text-align: right;
  }

  /* 与 SkillTable 表头同步：中间列被挤窄时按优先级逐步隐藏次要列，
     断点与表头一致，保证表头/行的列数始终对齐。 */
  @container skill-table (max-width: 620px) {
    .col-run {
      display: none;
    }
  }

  @container skill-table (max-width: 520px) {
    .col-version {
      display: none;
    }
  }

  @container skill-table (max-width: 450px) {
    .col-type {
      display: none;
    }
  }

  @container skill-table (max-width: 390px) {
    .col-caps {
      display: none;
    }
  }

  .ops {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
  }

  /* 更多菜单（<details> 零 JS 下拉） */
  .more {
    position: relative;
  }

  .more-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    color: var(--set-text-secondary);
    list-style: none;
    cursor: pointer;
    border-radius: 6px;
  }

  .more-btn::-webkit-details-marker {
    display: none;
  }

  .more-btn:hover {
    background: var(--set-hover-bg);
  }

  .more-menu {
    position: absolute;
    right: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 96px;
    padding: 4px;
    margin-top: 4px;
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
    margin-bottom: 4px;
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

  /* 开关 */
  .switch {
    position: relative;
    display: inline-block;
    width: 36px;
    height: 20px;
  }

  .switch input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .slider {
    position: absolute;
    inset: 0;
    cursor: pointer;
    background: #cbd3df;
    border-radius: 999px;
    transition: 0.2s;
  }

  .slider::before {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    content: '';
    background: #fff;
    border-radius: 50%;
    transition: 0.2s;
  }

  .switch input:checked + .slider {
    background: var(--set-primary);
  }

  .switch input:checked + .slider::before {
    transform: translateX(16px);
  }

  .switch input:disabled + .slider {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
