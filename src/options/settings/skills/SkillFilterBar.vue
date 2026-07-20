<!--
  搜索与筛选栏
  搜索框（防抖）+ 类型/风险/状态/适用智能体 4 个下拉 + 新建/上传按钮。
  新建/上传通过事件上抛给页面处理（P4 打开抽屉/弹层）。
-->
<template>
  <div ref="filterBarEl" class="filter-bar">
    <!-- 第一行：搜索框（撑满）+ 上传/新建按钮 -->
    <div class="filter-row filter-row-top">
      <label class="search-box">
        <SearchIcon :size="16" class="search-icon" />
        <input
          v-model="keyword"
          class="search-input"
          type="search"
          placeholder="搜索技能名称、标识或关键词"
          aria-label="搜索技能"
        />
      </label>

      <div class="filter-actions">
        <button class="btn-ghost" type="button" @click="emit('upload')">
          <UploadIcon :size="16" />
          上传
        </button>
        <button class="btn-primary" type="button" @click="emit('create')">
          <PlusIcon :size="16" />
          新建 Skill
        </button>
      </div>
    </div>

    <!-- 第二行：四个筛选下拉，等宽均分 -->
    <div class="filter-row filter-row-bottom">
      <select v-model="typeFilter" class="filter-select" aria-label="能力类型" @change="onFilterChanged">
        <option value="all">全部类型</option>
        <option value="cli">CLI</option>
        <option value="api">API</option>
        <option value="database">数据库</option>
        <option value="browser">浏览器</option>
        <option value="file">文件</option>
        <option value="mcp">MCP</option>
        <option value="workflow">工作流</option>
      </select>

      <select v-model="riskFilter" class="filter-select" aria-label="风险等级" @change="onFilterChanged">
        <option value="all">全部风险</option>
        <option value="high">高风险(L3+)</option>
        <option value="L0">L0</option>
        <option value="L1">L1</option>
        <option value="L2">L2</option>
        <option value="L3">L3</option>
        <option value="L4">L4</option>
        <option value="L5">L5</option>
      </select>

      <select v-model="statusFilter" class="filter-select" aria-label="状态" @change="onFilterChanged">
        <option value="all">全部状态</option>
        <option value="enabled">已启用</option>
        <option value="disabled">已停用</option>
        <option value="error">异常</option>
      </select>

      <select v-model="agentFilter" class="filter-select" aria-label="适用智能体" @change="onFilterChanged">
        <option value="all">全部智能体</option>
        <option value="planner">规划</option>
        <option value="navigator">执行</option>
        <option value="validator">校验</option>
      </select>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { SearchIcon, UploadIcon, PlusIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{ create: []; upload: [] }>()

  const { search, typeFilter, riskFilter, statusFilter, agentFilter, onFilterChanged } =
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

  /** 筛选栏根元素，用于监听自身宽度（容器查询隐藏第二行的判定依据） */
  const filterBarEl = ref<HTMLElement | null>(null)
  /** 与 @container (max-width: 640px) 保持一致的隐藏断点 */
  const NARROW_WIDTH = 640
  let observer: ResizeObserver | undefined

  /**
   * 窄宽时第二行 4 个下拉被容器查询隐藏，用户无从清除已选筛选。
   * 此处在宽度收窄到断点内时，把筛选值同步复位为"全部"，避免"看不见的过滤"。
   */
  function resetFiltersIfNarrow(width: number) {
    if (width > NARROW_WIDTH) return
    const hasActiveFilter =
      typeFilter.value !== 'all' ||
      riskFilter.value !== 'all' ||
      statusFilter.value !== 'all' ||
      agentFilter.value !== 'all'
    if (!hasActiveFilter) return
    typeFilter.value = 'all'
    riskFilter.value = 'all'
    statusFilter.value = 'all'
    agentFilter.value = 'all'
    onFilterChanged()
  }

  onMounted(() => {
    if (!filterBarEl.value) return
    observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (typeof width === 'number') resetFiltersIfNarrow(width)
    })
    observer.observe(filterBarEl.value)
  })

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
    observer?.disconnect()
  })
</script>

<style scoped>
  .filter-bar {
    container-type: inline-size;
    container-name: filter-bar;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  /* 每行内部横向排列 */
  .filter-row {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  /* 第二行四个下拉等宽均分整行 */
  .filter-row-bottom .filter-select {
    flex: 1;
    min-width: 0;
  }

  .search-box {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    /* 允许收缩，把空间优先让给按钮文字（按钮 flex-shrink:0） */
    min-width: 120px;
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
    /* 右侧留出原生下拉箭头的位置，避免窄宽下选项文字（如"全部智能体"）被箭头压住 */
    padding: 0 28px 0 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .filter-actions {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }

  .btn-ghost,
  .btn-primary {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 36px;
    padding: 0 14px;
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
    border-radius: 8px;
  }

  /* 筛选栏被挤窄时（如双面板同开）：隐藏第二行四个下拉，只留搜索框 + 操作按钮。
     下拉默认值均为"全部"（不过滤），隐藏后基础检索仍可用搜索框完成。 */
  @container filter-bar (max-width: 640px) {
    .filter-row-bottom {
      display: none;
    }
  }

  /* 筛选栏被侧边栏挤窄时：先丢弃按钮图标保住文字（宁可无图标也不换行）。
     图标来自子组件、渲染为无 class 的 <svg> 根元素，需用 :deep() 命中。 */
  @container filter-bar (max-width: 440px) {
    .filter-actions .btn-ghost :deep(svg),
    .filter-actions .btn-primary :deep(svg) {
      display: none;
    }
  }

  .btn-ghost {
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-ghost:hover {
    background: var(--set-hover-bg);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:hover {
    background: var(--set-primary-hover);
  }
</style>
