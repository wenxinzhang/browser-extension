<!--
  技能卡片（卡片视图单元）
  头部：图标 + 名/标识 + 来源徽章；正文：描述；页脚：分类·版本 + 状态开关 + 查看/编辑/更多。
  与表格行同数据同事件，卡片整体点击选中（触发详情抽屉）。
-->
<template>
  <div class="skill-card" :class="{ selected }" @click="emit('select', skill.id)">
    <div class="card-head">
      <span class="card-icon">{{ skill.icon }}</span>
      <div class="card-title">
        <span class="card-name">{{ skill.name }}</span>
        <span class="card-code">{{ skill.code }}</span>
      </div>
      <span class="source-badge" :style="{ color: src.color, background: src.bg }">{{ src.label }}</span>
    </div>

    <p class="card-desc">{{ skill.description || '—' }}</p>

    <div class="card-meta">
      <span class="meta-item">{{ categoryLabel }}</span>
      <span class="meta-dot">·</span>
      <span class="meta-item">{{ skill.version }}</span>
      <span class="meta-dot">·</span>
      <span class="meta-item">{{ updatedAt }}</span>
    </div>

    <div class="card-foot" @click.stop>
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

      <div class="card-ops">
        <button class="op-link" type="button" @click="emit('select', skill.id)">查看</button>
        <button class="op-link" type="button" :disabled="skill.builtin" @click="emit('edit', skill.id)">
          编辑
        </button>
        <details ref="menuEl" name="skill-card-menu" class="more">
          <summary class="op-link more-btn" aria-label="更多操作">
            <MoreIcon :size="16" />
          </summary>
          <div class="more-menu">
            <button type="button" @click="pick('versions')">查看版本</button>
            <button type="button" @click="pick('test')">运行测试</button>
            <template v-if="!skill.builtin">
              <button type="button" @click="pick('toggle')">{{ skill.enabled ? '停用' : '启用' }}</button>
              <button type="button" class="danger" @click="pick('delete')">删除</button>
            </template>
          </div>
        </details>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SkillConfig } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import { CATEGORY_LABEL, sourceMeta } from './skillMeta'
  import { useDismissDetails } from '../composables/useDismissDetails'
  import { MoreIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{ skill: SkillConfig; selected: boolean }>()
  const emit = defineEmits<{
    select: [id: string]
    toggle: [id: string, enabled: boolean]
    edit: [id: string]
    test: [id: string]
    versions: [id: string]
    delete: [id: string]
  }>()

  const menuEl = ref<HTMLDetailsElement | null>(null)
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
  .skill-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
    transition: border-color 0.15s, box-shadow 0.15s;
  }

  .skill-card:hover {
    border-color: var(--set-border-strong);
    box-shadow: 0 2px 8px rgb(0 0 0 / 6%);
  }

  .skill-card.selected {
    border-color: var(--set-primary);
    box-shadow: 0 0 0 2px var(--set-primary-light);
  }

  .card-head {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }

  .card-icon {
    flex-shrink: 0;
    font-size: 22px;
    line-height: 1.2;
  }

  .card-title {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    /* 撑开中间，把来源徽章推到右侧 */
    flex: 1;
  }

  .card-name {
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-code {
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-placeholder);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .source-badge {
    flex-shrink: 0;
    padding: 2px 10px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 6px;
  }

  .card-desc {
    display: -webkit-box;
    height: 36px;
    margin: 0;
    overflow: hidden;
    font-size: 13px;
    line-height: 1.4;
    color: var(--set-text-secondary);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .card-meta {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .meta-item {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta-dot {
    color: var(--set-text-placeholder);
  }

  .card-foot {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding-top: 10px;
    border-top: 1px solid var(--set-border);
  }

  /* —— 行内开关（与表格行同款） —— */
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
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .switch-label.on {
    color: var(--set-text-primary);
  }

  .card-ops {
    display: inline-flex;
    gap: 10px;
    align-items: center;
  }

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
    bottom: 100%;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 112px;
    padding: 4px;
    margin-bottom: 4px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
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
</style>
