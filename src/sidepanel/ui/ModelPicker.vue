<!--
  模型选择浮层（由 /model 命令唤起）
  替代原底部配置栏的模型下拉：列出全部已启用模型，选中即设为当前对话模型（写 activeModelId）。
  交互参考命令行工具的模型选择：数字序号 + 当前项打勾；支持点击、↑↓ 选择、Enter 确认、Esc 关闭。
  样式沿用侧栏 --ag-* 设计变量，与整体视觉统一。
-->
<template>
  <div class="mp-mask" @click.self="emit('close')">
    <div
      ref="cardRef"
      class="mp-card"
      role="listbox"
      aria-label="选择模型"
      tabindex="-1"
      @keydown="onKeydown"
    >
      <div class="mp-head">
        <span class="mp-title">选择模型</span>
        <button class="mp-close" type="button" aria-label="关闭" title="关闭" @click="emit('close')">
          <CloseIcon :size="15" />
        </button>
      </div>

      <p v-if="items.length === 0" class="mp-empty">
        还没有已启用的模型，先在设置中配置。
        <button class="mp-empty-btn" type="button" @click="onOpenSettings">打开设置</button>
      </p>

      <ul v-else ref="listRef" class="mp-list">
        <li
          v-for="(m, i) in items"
          :key="m.id"
          class="mp-item"
          :class="{ active: i === activeIndex, current: m.id === currentId }"
          role="option"
          :aria-selected="m.id === currentId"
          @mouseenter="activeIndex = i"
          @click="onPick(m.id)"
        >
          <span class="mp-index">{{ i + 1 }}</span>
          <span class="mp-info">
            <span class="mp-name">{{ m.name || m.modelId || '未命名模型' }}</span>
            <span class="mp-mid">{{ m.modelId || '未填写模型标识' }}</span>
          </span>
          <CheckIcon v-if="m.id === currentId" class="mp-check" :size="16" />
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, ref } from 'vue'
  import { useModels } from '../composables/useModels'
  import { resolveActiveModel } from '../../core/store/settings'
  import { CheckIcon, CloseIcon } from './icons'

  const emit = defineEmits<{
    /** 关闭浮层 */
    close: []
    /** 轻提示（切换成功等） */
    notify: [msg: string]
  }>()

  const { models, activeModelId, loaded, load, setActiveModel } = useModels()

  /** 键盘高亮索引 */
  const activeIndex = ref(0)
  /** 浮层卡片根：挂载后聚焦，让键盘（↑↓/Enter/Esc）直接可用 */
  const cardRef = ref<HTMLElement | null>(null)
  /** 列表根：键盘移动高亮时把当前项滚进可视区 */
  const listRef = ref<HTMLElement | null>(null)

  /** 把当前高亮项滚入视口（模型多、列表内部滚动时，↑↓ 不至于把高亮移出可视区） */
  function scrollActiveIntoView(): void {
    nextTick(() => {
      const li = listRef.value?.children[activeIndex.value] as HTMLElement | undefined
      li?.scrollIntoView({ block: 'nearest' })
    })
  }

  /** 可选模型：全部已启用（enabled !== false），与项目来源无关 */
  const items = computed(() => models.value.filter((m) => m.enabled !== false))

  /**
   * 当前生效模型的 id（打勾项）。跟随统一兜底链 resolveActiveModel
   * （activeModelId → primary → 首个），与设置页「主用模型」标签同源：
   * 即便用户从未手动选过（activeModelId 为 null），也会落在兜底模型上，
   * 两处不再分叉。
   */
  const currentId = computed(() => resolveActiveModel(models.value, activeModelId.value)?.id ?? null)

  onMounted(async () => {
    if (!loaded.value) await load()
    // 高亮默认落在当前模型上，方便直接回车确认
    const idx = items.value.findIndex((m) => m.id === currentId.value)
    activeIndex.value = idx >= 0 ? idx : 0
    cardRef.value?.focus()
  })

  /** 选中一个模型：写入 activeModelId 并关闭；按持久化结果如实提示 */
  async function onPick(id: string): Promise<void> {
    const m = items.value.find((x) => x.id === id)
    // 用 setActiveModel 的返回值而非共享 error ref 判断成败，避免并发写库串扰；
    // 写库失败时不谎报"已切换"
    const ok = await setActiveModel(id)
    if (!ok) emit('notify', '切换模型失败，请重试')
    else emit('notify', m ? `已切换到 ${m.name}` : '已切换模型')
    emit('close')
  }

  /** 打开独立设置页（无模型时的引导） */
  function onOpenSettings(): void {
    try {
      chrome.runtime.openOptionsPage()
    } catch {
      // 打开失败静默（极少见），不打断使用
    }
    emit('close')
  }

  /** 键盘：↑↓ 移动高亮、Enter 确认、Esc 关闭 */
  function onKeydown(e: KeyboardEvent): void {
    const n = items.value.length
    if (e.key === 'Escape') {
      e.preventDefault()
      emit('close')
      return
    }
    if (n === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      activeIndex.value = (activeIndex.value + 1) % n
      scrollActiveIntoView()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      activeIndex.value = (activeIndex.value - 1 + n) % n
      scrollActiveIntoView()
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      const m = items.value[activeIndex.value]
      if (m) void onPick(m.id)
    }
  }
</script>

<style scoped>
  .mp-mask {
    position: absolute;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgb(17 24 39 / 28%);
  }

  .mp-card {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 320px;
    max-height: 70%;
    overflow: hidden;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
    box-shadow: var(--ag-shadow-pop);
    outline: none;
  }

  .mp-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    font-size: 13px;
    font-weight: 600;
    color: var(--ag-text-primary);
    border-bottom: 1px solid var(--ag-border);
  }

  .mp-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .mp-close:hover {
    background: var(--ag-hover-bg, var(--ag-primary-light));
  }

  .mp-empty {
    padding: 20px 16px;
    margin: 0;
    font-size: 12px;
    line-height: 1.7;
    color: var(--ag-text-secondary);
    text-align: center;
  }

  .mp-empty-btn {
    display: inline-block;
    margin-top: 8px;
    padding: 6px 14px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--ag-primary);
    border: none;
    border-radius: var(--ag-radius-input);
  }

  .mp-list {
    flex: 1;
    padding: 6px;
    margin: 0;
    overflow-y: auto;
    list-style: none;
  }

  .mp-item {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 9px 10px;
    cursor: pointer;
    border-radius: var(--ag-radius-input);
  }

  .mp-item.active {
    background: var(--ag-primary-light);
  }

  .mp-index {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    font-size: 11px;
    font-weight: 600;
    color: var(--ag-text-secondary);
    background: var(--ag-page-bg);
    border-radius: 6px;
  }

  .mp-item.current .mp-index {
    color: #fff;
    background: var(--ag-primary);
  }

  .mp-info {
    display: flex;
    flex: 1;
    min-width: 0;
    flex-direction: column;
  }

  .mp-name {
    overflow: hidden;
    font-size: 13px;
    color: var(--ag-text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mp-mid {
    overflow: hidden;
    font-size: 11px;
    color: var(--ag-text-placeholder);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mp-check {
    flex-shrink: 0;
    color: var(--ag-primary);
  }
</style>
