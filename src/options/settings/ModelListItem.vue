<!--
  模型列表中的单张模型卡
  展示：首字母头像、名称 + 主用模型标签、提供方 + 启用状态标签、模型 ID。
  选中态：蓝色边框 + 右上角蓝色勾选圆。
-->
<template>
  <!-- 根节点为 div（role=button）而非 <button>：内部要放"删除"按钮，
       button 嵌套 button 是非法 HTML；这里手动补齐键盘可达（Enter/Space 选中）。 -->
  <div
    class="model-item"
    :class="{ selected }"
    role="button"
    :tabindex="0"
    :aria-pressed="selected"
    @click="$emit('select')"
    @keydown.enter.prevent="$emit('select')"
    @keydown.space.prevent="$emit('select')"
  >
    <div class="item-avatar" :style="{ background: avatarColor }">{{ avatarText }}</div>

    <div class="item-main">
      <div class="item-line item-line-head">
        <span class="item-name" :title="model.name || model.modelId">{{ model.name || model.modelId || '未命名模型' }}</span>
        <span v-if="isPrimary" class="tag tag-primary">主用模型</span>
        <!-- 非主用且已启用：给一个"设为主用"入口（停用模型设为主用不会生效，不给入口）。
             与卡片选中互不干扰：stop 阻断冒泡，点它只切主用、不进入编辑。悬停/聚焦淡入，同删除键。 -->
        <button
          v-else-if="model.enabled"
          class="set-primary-btn"
          type="button"
          :title="`将「${model.name || '未命名模型'}」设为主用模型`"
          @click.stop="$emit('set-primary')"
          @keydown.stop
        >
          设为主用
        </button>
      </div>
      <div class="item-line">
        <span class="item-provider">{{ providerLabel }}</span>
        <span class="tag" :class="model.enabled ? 'tag-on' : 'tag-off'">
          {{ model.enabled ? '启用中' : '未启用' }}
        </span>
      </div>
      <div class="item-id" :title="model.modelId">模型 ID: {{ model.modelId || '—' }}</div>
    </div>

    <span v-if="selected" class="item-check" aria-hidden="true">
      <CheckIcon :size="14" />
    </span>

    <!-- 删除按钮：默认隐藏，悬停/聚焦卡片时淡入。stop 阻止冒泡到卡片选中。 -->
    <button
      class="item-del"
      type="button"
      :title="`删除「${model.name || '未命名模型'}」`"
      :aria-label="`删除模型 ${model.name || '未命名模型'}`"
      @click.stop="$emit('remove')"
      @keydown.stop
    >
      <TrashIcon :size="14" />
    </button>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { ModelConfig, ModelProvider } from '../../core/types'
  import { CheckIcon, TrashIcon } from '../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 模型数据 */
    model: ModelConfig
    /** 是否选中（左栏编辑选中态，蓝框） */
    selected: boolean
    /** 是否为当前生效的主用模型（由上层按兜底链 resolveActiveModel 判定，与侧栏选择同源） */
    isPrimary: boolean
  }>()

  defineEmits<{
    /** 点击选中 */
    (e: 'select'): void
    /** 点击删除按钮 */
    (e: 'remove'): void
    /** 点击"设为主用"按钮 */
    (e: 'set-primary'): void
  }>()

  /** 提供方展示名 */
  const providerLabel = computed(() => {
    const map: Record<ModelProvider, string> = {
      openai: 'OpenAI',
      claude: 'Anthropic',
      gemini: 'Google',
      ollama: '本地部署'
    }
    return map[props.model.provider] ?? props.model.provider
  })

  /** 头像文字：取名称首字符（大写） */
  const avatarText = computed(() => (props.model.name || '?').trim().charAt(0).toUpperCase())

  /** 头像底色：按 provider 稳定取色 */
  const avatarColor = computed(() => {
    const map: Record<ModelProvider, string> = {
      openai: '#10a37f',
      claude: '#d97757',
      gemini: '#4285f4',
      ollama: '#6b7280'
    }
    return map[props.model.provider] ?? '#6b7280'
  })
</script>

<style scoped>
  .model-item {
    position: relative;
    display: flex;
    gap: 12px;
    align-items: flex-start;
    width: 100%;
    padding: 14px;
    text-align: left;
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 10px;
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }

  .model-item:hover {
    border-color: var(--set-primary);
  }

  .model-item.selected {
    border-color: var(--set-primary);
    box-shadow: 0 0 0 3px var(--set-primary-light);
  }

  .item-avatar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    font-size: 16px;
    font-weight: 700;
    color: #fff;
    border-radius: 8px;
  }

  .item-main {
    flex: 1;
    min-width: 0;
  }

  .item-line {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 4px;
  }

  /* 名称行右侧留出选中勾选圆（右上角 top/right:12px，20px 圆）的空间，
     避免选中卡片时"设为主用"/主用标签滑到勾选圆下方被压住。 */
  .item-line-head {
    padding-right: 26px;
  }

  .item-name {
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .item-provider {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .item-id {
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-placeholder);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag {
    flex-shrink: 0;
    padding: 1px 8px;
    font-size: 11px;
    border-radius: 999px;
  }

  .tag-primary {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  /* "设为主用"按钮：默认透明不占视觉，悬停/键盘聚焦卡片时淡入（同删除键交互）。
     放在名称行内、主用标签的位置，主用卡显示标签、非主用卡显示此按钮，二者互斥不重叠。 */
  .set-primary-btn {
    flex-shrink: 0;
    padding: 1px 8px;
    font-size: 11px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-primary);
    border-radius: 999px;
    opacity: 0;
    transition:
      opacity 0.15s,
      background 0.15s;
  }

  .model-item:hover .set-primary-btn,
  .model-item:focus-within .set-primary-btn {
    opacity: 1;
  }

  .set-primary-btn:hover {
    background: var(--set-primary-light);
  }

  .set-primary-btn:focus-visible {
    opacity: 1;
    outline: 2px solid var(--set-primary);
    outline-offset: 1px;
  }

  .tag-on {
    color: var(--set-success);
    background: #e8f9ef;
  }

  .tag-off {
    color: var(--set-text-placeholder);
    background: var(--set-hover-bg);
  }

  .item-check {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    color: #fff;
    background: var(--set-primary);
    border-radius: 50%;
  }

  /* 删除按钮：右下角，默认透明不占视觉；悬停/键盘聚焦卡片时淡入。
     放右下避开右上角的选中勾选圆，二者不打架。 */
  .item-del {
    position: absolute;
    right: 10px;
    bottom: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    color: var(--set-text-placeholder);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 6px;
    opacity: 0;
    transition:
      opacity 0.15s,
      color 0.15s,
      border-color 0.15s;
  }

  .model-item:hover .item-del,
  .model-item:focus-within .item-del {
    opacity: 1;
  }

  .item-del:hover {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }

  /* 键盘聚焦删除按钮本身时也保持可见（focus-within 已覆盖，这里加清晰焦点环） */
  .item-del:focus-visible {
    opacity: 1;
    outline: 2px solid var(--set-danger);
    outline-offset: 1px;
  }
</style>
