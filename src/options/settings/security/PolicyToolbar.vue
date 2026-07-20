<!--
  策略工作区工具栏
  左：当前分类标题 + 说明；右：状态筛选 + 搜索框 + 新建按钮。
-->
<template>
  <div class="toolbar">
    <div class="tb-text">
      <h2 class="tb-title">{{ title }}</h2>
      <p class="tb-sub">{{ sub }}</p>
    </div>
    <div class="tb-actions">
      <label class="status-box">
        <select class="status-select" aria-label="状态筛选" :value="status" @change="onStatus">
          <option v-for="o in STATUS_FILTER_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </label>
      <div class="search-box">
        <SearchIcon :size="15" class="search-icon" />
        <input
          class="search-input"
          type="search"
          placeholder="搜索策略名称、说明…"
          :value="keyword"
          @input="onSearch"
        />
      </div>
      <button class="new-btn" type="button" @click="$emit('create')">
        <PlusIcon :size="16" />
        新建策略
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useSecurityPolicies } from './useSecurityPolicies'
  import { CATEGORY_META, STATUS_FILTER_OPTIONS } from './securityMeta'
  import { SearchIcon, PlusIcon } from '../../../sidepanel/ui/icons'
  import type { SecurityPolicyStatus, SecurityPolicyCategory } from '../../../core/types'

  defineEmits<{ (e: 'create'): void }>()

  const { category, status, keyword, setStatus, setKeyword } = useSecurityPolicies()

  const title = computed(() => CATEGORY_META[category.value].label)
  const sub = computed(() => SUB_TEXT[category.value])

  /** 各分类工作区副标题 */
  const SUB_TEXT: Record<SecurityPolicyCategory, string> = {
    access_control: '控制谁能访问哪些工具、资源与操作',
    data_protection: '保护敏感数据的读取、脱敏与留存',
    content_security: '拦截危险命令与不合规内容',
    session_security: '管理会话生命周期与危险动作确认',
    behavior_audit: '记录并审计智能体的关键行为'
  }

  function onStatus(e: Event): void {
    setStatus((e.target as HTMLSelectElement).value as SecurityPolicyStatus | 'all')
  }

  function onSearch(e: Event): void {
    setKeyword((e.target as HTMLInputElement).value)
  }
</script>

<style scoped>
  .toolbar {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
  }

  .tb-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .tb-sub {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .tb-actions {
    display: flex;
    flex-shrink: 0;
    gap: 10px;
    align-items: center;
  }

  .status-select {
    height: 34px;
    padding: 0 8px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .search-box {
    position: relative;
    display: flex;
    align-items: center;
  }

  .search-icon {
    position: absolute;
    left: 10px;
    color: var(--set-text-placeholder);
    pointer-events: none;
  }

  .search-input {
    width: 220px;
    height: 34px;
    padding: 0 10px 0 32px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .search-input:focus {
    outline: none;
    border-color: var(--set-primary);
  }

  .new-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: 1px solid var(--set-primary);
    border-radius: 8px;
  }

  .new-btn:hover {
    opacity: 0.92;
  }

  /* 窄宽度：操作区换行到标题下方并铺满 */
  @container security-page (max-width: 720px) {
    .toolbar {
      flex-direction: column;
    }

    .tb-actions {
      flex-wrap: wrap;
      width: 100%;
    }

    .search-box,
    .search-input {
      flex: 1;
      width: auto;
    }
  }
</style>
