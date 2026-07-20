<!--
  搜索与筛选栏
  搜索框（防抖 250ms）+ 类型/风险/状态 3 个下拉 + 新建工具按钮。
  新建通过事件上抛给页面处理（打开编辑抽屉）。
-->
<template>
  <div class="filter-bar">
    <label class="search-box">
      <SearchIcon :size="16" class="search-icon" />
      <input
        v-model="keyword"
        class="search-input"
        type="search"
        placeholder="搜索工具名称、标识或关键词"
        aria-label="搜索工具"
      />
    </label>

    <select v-model="typeFilter" class="filter-select" aria-label="工具类型" @change="onFilterChanged">
      <option value="all">类型: 全部</option>
      <option v-for="c in CATEGORY_ORDER" :key="c" :value="c">{{ categoryLabel(c) }}</option>
    </select>

    <select v-model="riskFilter" class="filter-select" aria-label="风险等级" @change="onFilterChanged">
      <option value="all">风险等级: 全部</option>
      <option value="high">高风险(L3+)</option>
      <option v-for="r in RISK_ORDER" :key="r" :value="r">{{ r }}</option>
    </select>

    <select v-model="statusFilter" class="filter-select" aria-label="状态" @change="onFilterChanged">
      <option value="all">状态: 全部</option>
      <option value="enabled">已启用</option>
      <option value="disabled">已停用</option>
      <option value="error">异常</option>
      <option value="pending_approval">待审批</option>
    </select>

    <div class="filter-actions">
      <button class="btn-primary" type="button" @click="emit('create')">
        <PlusIcon :size="16" />
        新建工具
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue'
  import { useToolsAdmin } from './useToolsAdmin'
  import { CATEGORY_ORDER, RISK_ORDER, categoryLabel } from './toolMeta'
  import { SearchIcon, PlusIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{ create: [] }>()

  const { search, typeFilter, riskFilter, statusFilter, onFilterChanged } = useToolsAdmin()

  /** 本地输入值，防抖后写入共享 search */
  const keyword = ref(search.value)
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(keyword, (v) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      search.value = v
      onFilterChanged()
    }, 250)
  })

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
  })
</script>

<style scoped>
  .filter-bar {
    display: flex;
    /* 不换行：搜索框自适应收缩，保证 3 个下拉 + 新建工具始终在同一行 */
    flex-wrap: nowrap;
    gap: 10px;
    align-items: center;
  }

  .search-box {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    /* 窄宽下允许搜索框收缩，把空间让给下拉与按钮 */
    min-width: 140px;
  }

  .search-icon {
    position: absolute;
    left: 10px;
    color: var(--set-text-placeholder);
    pointer-events: none;
  }

  .search-input {
    width: 100%;
    height: 36px;
    padding: 0 12px 0 32px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .search-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .filter-select {
    height: 36px;
    padding: 0 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
    /* 不参与收缩，保持各下拉可读宽度 */
    flex-shrink: 0;
  }

  .filter-actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    margin-left: auto;
  }

  .btn-primary {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    height: 36px;
    padding: 0 14px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .btn-primary:hover {
    background: var(--set-primary-hover);
  }
</style>
