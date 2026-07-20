<!--
  工具表格单行
  展示 名称/类型/描述/风险/状态；操作列含启停开关与更多菜单（编辑/运行测试/查看日志/删除）。
  行点击选中（触发详情）；操作列点击不冒泡到选中。内置工具不显示删除项。
-->
<template>
  <tr class="tool-row" :class="{ selected }" @click="emit('select', tool.id)">
    <td class="col-name">
      <span class="row-icon">{{ tool.icon || '🔧' }}</span>
      <span class="name-text">
        <span class="name-main">{{ tool.name }}</span>
      </span>
      <span v-if="tool.builtin" class="builtin-badge">内置</span>
      <span v-if="tool.builtin && !tool.registered" class="unreg-badge">未接入</span>
    </td>
    <td class="col-type">
      <span
        class="type-badge"
        :style="{ color: category.color, background: category.bg }"
        :title="category.label"
        >{{ category.label }}</span
      >
    </td>
    <td class="col-desc">
      <span class="desc-text" :title="tool.description">{{ tool.description || '—' }}</span>
    </td>
    <td class="col-risk">
      <span class="risk-badge" :style="{ color: risk.color, background: risk.bg }">{{ risk.label }}</span>
    </td>
    <td class="col-status">
      <span class="status-dot" :style="{ background: status.color }"></span>
      {{ status.label }}
    </td>
    <td class="col-ops" @click.stop>
      <div class="ops">
        <label
          class="switch"
          :title="systemRequired ? '系统必需工具，不可停用' : tool.enabled ? '点击停用' : '点击启用'"
        >
          <input
            type="checkbox"
            :checked="tool.enabled"
            :disabled="systemRequired"
            @change="emit('toggle', tool.id, ($event.target as HTMLInputElement).checked)"
          />
          <span class="slider"></span>
        </label>
        <details ref="menuEl" name="tool-row-menu" class="more">
          <summary class="more-btn" aria-label="更多操作"><MoreIcon :size="16" /></summary>
          <div class="more-menu" :class="{ 'drop-up': dropUp }">
            <button type="button" @click="pick('edit')">编辑</button>
            <button type="button" @click="pick('test')">运行测试</button>
            <button type="button" @click="pick('logs')">查看日志</button>
            <button v-if="!tool.builtin" type="button" class="danger" @click="pick('delete')">
              删除
            </button>
          </div>
        </details>
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { ToolConfig } from '../../../core/types'
  import { RISK_META, STATUS_META, CATEGORY_META } from './toolMeta'
  import { isSystemRequired } from '../../../core/tools/toolCatalog'
  import { MoreIcon } from '../../../sidepanel/ui/icons'
  import { useDismissDetails } from '../composables/useDismissDetails'

  const props = defineProps<{ tool: ToolConfig; selected: boolean; dropUp?: boolean }>()
  const emit = defineEmits<{
    select: [id: string]
    toggle: [id: string, enabled: boolean]
    edit: [id: string]
    delete: [id: string]
    test: [id: string]
    logs: [id: string]
  }>()

  /** 更多菜单 <details> 引用（选完收起） */
  const menuEl = ref<HTMLDetailsElement | null>(null)
  // 点击菜单外部 / 按 Esc 时自动收起（原生 details 不含此行为）
  useDismissDetails(menuEl)

  /** 选择更多菜单项后收起并上抛（逐一分派，满足具名 emit 的类型约束） */
  function pick(action: 'edit' | 'delete' | 'test' | 'logs'): void {
    if (menuEl.value) menuEl.value.open = false
    const id = props.tool.id
    if (action === 'edit') emit('edit', id)
    else if (action === 'delete') emit('delete', id)
    else if (action === 'test') emit('test', id)
    else emit('logs', id)
  }

  const risk = computed(() => RISK_META[props.tool.riskLevel])
  const status = computed(() => STATUS_META[props.tool.status])
  /** 分类元数据（标签 + 徽章配色），未知分类回退到「外部服务」样式避免渲染空徽章 */
  const category = computed(() => CATEGORY_META[props.tool.category] ?? CATEGORY_META.external)
  /** 系统必需工具（如 done）不可停用，开关禁用 */
  const systemRequired = computed(() => isSystemRequired(props.tool.name))
</script>

<style scoped>
  .tool-row {
    cursor: pointer;
    border-bottom: 1px solid var(--set-border);
  }

  .tool-row:hover {
    background: var(--set-hover-bg);
  }

  .tool-row.selected {
    background: var(--set-primary-light);
  }

  .tool-row td {
    padding: 10px 12px;
    font-size: 13px;
    color: var(--set-text-primary);
    vertical-align: middle;
  }

  .col-name {
    display: flex;
    gap: 8px;
    align-items: center;
    /* 定宽单元格：极窄时把图标+徽章的溢出裁在本列内，不侵入相邻「类型」列 */
    overflow: hidden;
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

  .builtin-badge,
  .unreg-badge {
    flex-shrink: 0;
    padding: 1px 6px;
    font-size: 10px;
    color: var(--set-text-secondary);
    white-space: nowrap;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 999px;
  }

  /* 未接入：以危险色描边区分，提示该内置工具当前不在运行时注册表中 */
  .unreg-badge {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }

  /* 类型列：徽章 chip，超出省略（避免窄栏下逐字竖排） */
  .col-type {
    overflow: hidden;
  }

  .type-badge {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    padding: 2px 8px;
    font-size: 12px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
    border-radius: 6px;
  }

  .desc-text {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--set-text-secondary);
  }

  .risk-badge {
    padding: 2px 8px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 6px;
  }

  /* 状态列不换行，避免「已启用」等文案在窄栏下逐字竖排 */
  .col-status {
    white-space: nowrap;
  }

  .status-dot {
    display: inline-block;
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 50%;
  }

  .col-ops {
    text-align: right;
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
