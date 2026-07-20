<!--
  运行日志详情抽屉（右侧滑入）
  头部：摘要 + 类型/状态标签 + 关闭；5 个页签：基本信息 / 调用详情 / 输入输出 / 执行链路 / 原始数据
  （安全策略类的审批字段在「调用详情」中展示）。teleport 到 body，遮罩点击 / ESC 关闭。
-->
<template>
  <teleport to="body">
    <div class="drawer-mask" @click.self="$emit('close')">
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="log-detail-title">
        <header class="drawer-head">
          <div class="head-text">
            <h3 id="log-detail-title" class="head-title">{{ log.summary }}</h3>
            <div class="head-tags">
              <LogTypeTag :category="log.category" />
              <LogStatusTag :status="log.status" />
              <span class="head-time">{{ formatDateTime(log.startedAt) }}</span>
            </div>
          </div>
          <button class="close-btn" type="button" aria-label="关闭" @click="$emit('close')">
            <CloseIcon :size="18" />
          </button>
        </header>

        <nav class="tab-bar" role="tablist">
          <button
            v-for="t in tabs"
            :key="t.key"
            class="tab"
            :class="{ active: active === t.key }"
            type="button"
            role="tab"
            :aria-selected="active === t.key"
            @click="active = t.key"
          >
            {{ t.label }}
          </button>
        </nav>

        <div class="tab-panel" role="tabpanel">
          <LogDetailBasic v-if="active === 'basic'" :log="log" />
          <LogDetailCall v-else-if="active === 'call'" :log="log" />
          <LogDetailIO v-else-if="active === 'io'" :log="log" />
          <LogDetailTrace v-else-if="active === 'trace'" :log="log" @select="$emit('select', $event)" />
          <LogDetailRaw v-else :log="log" />
        </div>
      </aside>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, onMounted, onUnmounted } from 'vue'
  import type { RunLog } from '../../../../core/types'
  import { formatDateTime } from '../../../../core/util/time'
  import { CloseIcon } from '../../../../sidepanel/ui/icons'
  import LogTypeTag from '../LogTypeTag.vue'
  import LogStatusTag from '../LogStatusTag.vue'
  import LogDetailBasic from './LogDetailBasic.vue'
  import LogDetailCall from './LogDetailCall.vue'
  import LogDetailIO from './LogDetailIO.vue'
  import LogDetailTrace from './LogDetailTrace.vue'
  import LogDetailRaw from './LogDetailRaw.vue'

  defineProps<{ log: RunLog }>()
  const emit = defineEmits<{ (e: 'close'): void; (e: 'select', id: string): void }>()

  type TabKey = 'basic' | 'call' | 'io' | 'trace' | 'raw'

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'basic', label: '基本信息' },
    { key: 'call', label: '调用详情' },
    { key: 'io', label: '输入输出' },
    { key: 'trace', label: '执行链路' },
    { key: 'raw', label: '原始数据' }
  ]

  const active = ref<TabKey>('basic')

  /** ESC 关闭 */
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') emit('close')
  }
  onMounted(() => document.addEventListener('keydown', onKey))
  onUnmounted(() => document.removeEventListener('keydown', onKey))
</script>

<style scoped>
  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    justify-content: flex-end;
    background: rgba(15, 23, 42, 0.35);
  }

  .drawer {
    display: flex;
    flex-direction: column;
    width: 520px;
    max-width: 92vw;
    height: 100%;
    background: var(--set-card-bg);
    box-shadow: -8px 0 24px rgba(15, 23, 42, 0.12);
    animation: slide-in 0.18s ease-out;
  }

  @keyframes slide-in {
    from {
      transform: translateX(24px);
      opacity: 0.6;
    }
  }

  .drawer-head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 18px 20px 14px;
    border-bottom: 1px solid var(--set-border);
  }

  .head-title {
    margin: 0 0 8px;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .head-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .head-time {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .close-btn {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 6px;
  }

  .close-btn:hover {
    background: var(--set-hover-bg);
  }

  .tab-bar {
    display: flex;
    gap: 4px;
    padding: 0 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .tab {
    padding: 10px 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
  }

  .tab:hover {
    color: var(--set-text-primary);
  }

  .tab.active {
    color: var(--set-primary);
    border-bottom-color: var(--set-primary);
  }

  .tab-panel {
    flex: 1;
    padding: 18px 20px;
    overflow-y: auto;
  }
</style>
