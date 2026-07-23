<!--
  技能表格单行
  展示 技能(图标+名+标识+描述) / 分类 / 来源徽章 / 版本 / 状态(行内开关) / 最近更新 / 操作。
  行点击选中（触发详情抽屉）；操作列与开关点击不冒泡到选中。
-->
<template>
  <tr class="skill-row" :class="{ selected }" @click="emit('select', skill.id)">
    <td class="col-name">
      <div class="name-cell">
        <span class="row-icon">{{ skill.icon }}</span>
        <span class="name-text">
          <span class="name-line">
            <span class="name-main">{{ skill.name }}</span>
            <span class="name-code">{{ skill.code }}</span>
          </span>
          <span class="name-desc">{{ skill.description || '—' }}</span>
        </span>
      </div>
    </td>
    <td class="col-cat muted">{{ categoryLabel }}</td>
    <td class="col-source">
      <span class="source-badge" :style="{ color: src.color, background: src.bg }">{{ src.label }}</span>
    </td>
    <td class="col-version muted">{{ skill.version }}</td>
    <td class="col-status" @click.stop>
      <label class="switch-row" :title="skill.enabled ? '停用' : '启用'">
        <span class="switch">
          <input
            type="checkbox"
            :checked="skill.enabled"
            :disabled="skill.builtin"
            @change="emit('toggle', skill.id, ($event.target as HTMLInputElement).checked)"
          />
          <span class="slider"></span>
        </span>
        <span class="switch-label" :class="{ on: skill.enabled }">
          {{ skill.enabled ? '已启用' : '已停用' }}
        </span>
      </label>
    </td>
    <td class="col-updated muted">{{ updatedAt }}</td>
    <td class="col-ops" @click.stop>
      <div class="ops">
        <button class="op-link" type="button" @click="emit('select', skill.id)">查看</button>
        <button class="op-link" type="button" :disabled="skill.builtin" @click="emit('edit', skill.id)">
          编辑
        </button>
        <details ref="menuEl" name="skill-row-menu" class="more">
          <summary class="op-link more-btn" aria-label="更多操作">
            <MoreIcon :size="16" />
          </summary>
          <div class="more-menu" :class="{ 'drop-up': dropUp }">
            <button type="button" @click="pick('versions')">查看版本</button>
            <button type="button" @click="pick('test')">运行测试</button>
            <template v-if="!skill.builtin">
              <button type="button" @click="pick('toggle')">{{ skill.enabled ? '停用' : '启用' }}</button>
              <button type="button" class="danger" @click="pick('delete')">删除</button>
            </template>
          </div>
        </details>
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SkillConfig } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { CATEGORY_LABEL, sourceMeta } from './skillMeta'
  import { useDismissDetails } from '../composables/useDismissDetails'
  import { MoreIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{ skill: SkillConfig; selected: boolean; dropUp?: boolean }>()
  const emit = defineEmits<{
    select: [id: string]
    toggle: [id: string, enabled: boolean]
    edit: [id: string]
    test: [id: string]
    versions: [id: string]
    delete: [id: string]
  }>()

  /** 更多菜单 <details> 引用（选完收起） */
  const menuEl = ref<HTMLDetailsElement | null>(null)
  // 点击菜单外部 / 按 Esc 时自动收起（原生 details 不含此行为）
  useDismissDetails(menuEl)

  /** 选择更多菜单项后收起并上抛 */
  function pick(action: 'toggle' | 'test' | 'versions' | 'delete'): void {
    if (menuEl.value) menuEl.value.open = false
    if (action === 'toggle') emit('toggle', props.skill.id, !props.skill.enabled)
    else if (action === 'test') emit('test', props.skill.id)
    else if (action === 'versions') emit('versions', props.skill.id)
    else emit('delete', props.skill.id)
  }

  const categoryLabel = computed(() => CATEGORY_LABEL[props.skill.category])
  const src = computed(() => sourceMeta(props.skill.builtin, props.skill.source))
  const updatedAt = computed(() =>
    formatDateTime(props.skill.updatedAt ?? props.skill.lastRunAt ?? props.skill.createdAt)
  )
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
    padding: 14px 12px;
    font-size: 13px;
    color: var(--set-text-primary);
    vertical-align: middle;
  }

  /* 名称单元格：flex 布局放在内层 div，td 保持 table-cell，
     table-layout:fixed 才能按列宽约束它、名称过长走省略号而非撑破列 */
  .name-cell {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    min-width: 0;
  }

  .row-icon {
    flex-shrink: 0;
    margin-top: 1px;
    font-size: 18px;
  }

  .name-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .name-line {
    display: flex;
    gap: 8px;
    align-items: baseline;
    min-width: 0;
  }

  .name-main {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name-code {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .name-desc {
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 分类/版本/最近更新：单行省略，绝不逐字竖排换行 */
  .col-cat,
  .col-version,
  .col-updated {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .col-source,
  .col-status {
    white-space: nowrap;
  }

  .source-badge {
    display: inline-block;
    padding: 2px 10px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 6px;
  }

  .muted {
    color: var(--set-text-secondary);
  }

  /* —— 行内开关 —— */
  .switch-row {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    cursor: pointer;
  }

  .switch {
    position: relative;
    display: inline-block;
    flex-shrink: 0;
    width: 36px;
    height: 20px;
  }

  .switch input {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
  }

  .slider {
    position: absolute;
    inset: 0;
    background: var(--set-border-strong);
    border-radius: 999px;
    transition: background 0.15s;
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
    box-shadow: 0 1px 2px rgb(0 0 0 / 20%);
    transition: transform 0.15s;
  }

  .switch input:checked + .slider {
    background: var(--set-primary);
  }

  .switch input:checked + .slider::before {
    transform: translateX(16px);
  }

  .switch input:disabled + .slider {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .switch-label {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .switch-label.on {
    color: var(--set-text-primary);
  }

  .col-ops {
    text-align: right;
  }

  .ops {
    display: inline-flex;
    gap: 12px;
    align-items: center;
    justify-content: flex-end;
  }

  /* 操作文字链接（查看 / 编辑） */
  .op-link {
    display: inline-flex;
    align-items: center;
    padding: 0;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .op-link:hover {
    text-decoration: underline;
  }

  .op-link:disabled {
    color: var(--set-text-placeholder);
    cursor: not-allowed;
    text-decoration: none;
  }

  /* 更多菜单（<details> 零 JS 下拉） */
  .more {
    position: relative;
  }

  .more-btn {
    list-style: none;
    color: var(--set-text-secondary);
  }

  .more-btn:hover {
    color: var(--set-text-primary);
    text-decoration: none;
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
    min-width: 112px;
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

  /* 中间列被挤窄时按优先级逐步隐藏次要列，与 SkillTable 表头断点一致。 */
  @container skill-table (max-width: 720px) {
    .col-updated {
      display: none;
    }
  }

  @container skill-table (max-width: 600px) {
    .col-version {
      display: none;
    }
  }

  @container skill-table (max-width: 500px) {
    .col-cat {
      display: none;
    }
  }
</style>
