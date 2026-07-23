<!--
  搜索与筛选栏
  搜索框（防抖）+ 分类/状态/来源 3 个下拉 + 右侧「条目/卡片」视图切换段控。
  新建/上传已上移到页面顶栏（HUB/ZIP 导入），本栏不再含动作按钮。
-->
<template>
  <div class="filter-bar">
    <label class="search-box">
      <SearchIcon :size="16" class="search-icon" />
      <input
        v-model="keyword"
        class="search-input"
        type="search"
        placeholder="搜索技能名称、标识或描述"
        aria-label="搜索技能"
      />
    </label>

    <div class="filter-selects">
      <select v-model="category" class="filter-select" aria-label="分类" @change="onFilterChanged">
        <option value="all">全部分类</option>
        <option value="query">查询类</option>
        <option value="generation">生成类</option>
        <option value="operation">操作类</option>
        <option value="cli">CLI 操作类</option>
        <option value="decision">规则/决策类</option>
        <option value="workflow">工作流编排</option>
      </select>

      <select v-model="statusFilter" class="filter-select" aria-label="状态" @change="onFilterChanged">
        <option value="all">全部状态</option>
        <option value="enabled">已启用</option>
        <option value="disabled">已停用</option>
        <option value="error">异常</option>
      </select>

      <select v-model="sourceFilter" class="filter-select" aria-label="来源" @change="onFilterChanged">
        <option value="all">全部来源</option>
        <option value="installed">自定义</option>
        <option value="builtin">内置</option>
        <option value="hub">市场</option>
      </select>
    </div>

    <div class="view-toggle" role="group" aria-label="视图切换">
      <button
        class="vt-btn"
        :class="{ active: viewMode === 'list' }"
        type="button"
        :aria-pressed="viewMode === 'list'"
        @click="viewMode = 'list'"
      >
        <ListIcon :size="16" />
        条目
      </button>
      <button
        class="vt-btn"
        :class="{ active: viewMode === 'card' }"
        type="button"
        :aria-pressed="viewMode === 'card'"
        @click="viewMode = 'card'"
      >
        <GridIcon :size="16" />
        卡片
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { SearchIcon, ListIcon, GridIcon } from '../../../sidepanel/ui/icons'

  const { search, category, statusFilter, sourceFilter, viewMode, onFilterChanged } =
    useSkillsAdmin()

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
    container-type: inline-size;
    container-name: filter-bar;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .filter-selects {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  .search-box {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    /* 允许收缩，把空间优先让给下拉与视图切换 */
    min-width: 160px;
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
    flex-shrink: 0;
    width: auto;
    height: 36px;
    /* 右侧留出原生下拉箭头位置，避免选项文字被箭头压住 */
    padding: 0 28px 0 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  /* 视图切换段控：两个按钮拼成一个分段控件 */
  .view-toggle {
    display: inline-flex;
    flex-shrink: 0;
    padding: 2px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .vt-btn {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 30px;
    padding: 0 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
    white-space: nowrap;
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 6px;
  }

  .vt-btn.active {
    color: var(--set-primary);
    background: var(--set-card-bg);
    box-shadow: 0 1px 3px rgb(0 0 0 / 10%);
  }

  /* 筛选栏被挤窄时：三个下拉整体换行到第二行、撑满等分，搜索框与视图切换保持首行。 */
  @container filter-bar (max-width: 720px) {
    .filter-selects {
      flex: 1 0 100%;
      order: 3;
    }

    .filter-selects .filter-select {
      flex: 1;
      min-width: 0;
    }
  }
</style>
