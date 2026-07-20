<!--
  运行日志筛选栏
  搜索（防抖）/ 日期区间 / 日志级别 / 状态 / 模块 / 重置 / 导出日志。
  各筛选写入 useRunLogs 并回到第 1 页；导出仅 emit，交由页面打开导出弹窗。
-->
<template>
  <div class="filter-bar">
    <!-- 搜索 -->
    <div class="search-box">
      <SearchIcon :size="16" class="search-icon" />
      <input
        v-model="kw"
        class="search-input"
        type="text"
        placeholder="搜索关键词、请求 ID、模块名"
        @input="onSearchInput"
      />
    </div>

    <!-- 日期区间 -->
    <div class="date-box">
      <input v-model="startStr" class="date-input" type="date" aria-label="开始日期" @change="onDateChange" />
      <span class="date-sep">~</span>
      <input v-model="endStr" class="date-input" type="date" aria-label="结束日期" @change="onDateChange" />
      <CalendarIcon :size="15" class="date-icon" />
    </div>

    <!-- 级别 -->
    <label class="select-box">
      <span class="select-prefix">日志级别:</span>
      <select v-model="level" class="select-el" @change="onFilterChanged">
        <option value="all">全部</option>
        <option v-for="(lbl, val) in LEVEL_LABEL" :key="val" :value="val">{{ lbl }}</option>
      </select>
      <ChevronDownIcon :size="14" class="select-caret" />
    </label>

    <!-- 状态 -->
    <label class="select-box">
      <span class="select-prefix">状态:</span>
      <select v-model="status" class="select-el" @change="onFilterChanged">
        <option value="all">全部</option>
        <option v-for="(m, val) in STATUS_META" :key="val" :value="val">{{ m.label }}</option>
      </select>
      <ChevronDownIcon :size="14" class="select-caret" />
    </label>

    <!-- 模块（窄宽隐藏） -->
    <label class="select-box select-box--module">
      <span class="select-prefix">模块:</span>
      <select v-model="moduleFilter" class="select-el" @change="onFilterChanged">
        <option value="all">全部</option>
        <option v-for="m in modules" :key="m" :value="m">{{ m }}</option>
      </select>
      <ChevronDownIcon :size="14" class="select-caret" />
    </label>

    <div class="spacer"></div>

    <!-- 重置（窄宽仅留图标） -->
    <button class="tool-btn tool-btn--reset" type="button" title="重置" aria-label="重置" @click="onReset">
      <RegenIcon :size="15" />
      <span class="tool-btn-label">重置</span>
    </button>
    <!-- 导出 -->
    <button class="tool-btn primary" type="button" @click="$emit('export')">
      <DownloadIcon :size="15" />
      导出日志
    </button>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { useRunLogs } from './useRunLogs'
  import { LEVEL_LABEL, STATUS_META } from './logMeta'
  import {
    SearchIcon,
    CalendarIcon,
    ChevronDownIcon,
    RegenIcon,
    DownloadIcon
  } from '../../../sidepanel/ui/icons'

  defineEmits<{ (e: 'export'): void }>()

  const { search, level, status, moduleFilter, startTime, endTime, modules, onFilterChanged, resetFilters } =
    useRunLogs()

  /** 本地搜索输入（防抖后写入 store） */
  const kw = ref(search.value)
  let timer: ReturnType<typeof setTimeout> | null = null
  function onSearchInput(): void {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      search.value = kw.value.trim()
      onFilterChanged()
    }, 250)
  }

  /** 日期字符串（yyyy-mm-dd）本地态 */
  const startStr = ref('')
  const endStr = ref('')
  function onDateChange(): void {
    // 开始日期取当天 00:00，结束日期取当天 23:59:59.999，含端点
    startTime.value = startStr.value ? new Date(`${startStr.value}T00:00:00`).getTime() : null
    endTime.value = endStr.value ? new Date(`${endStr.value}T23:59:59.999`).getTime() : null
    onFilterChanged()
  }

  /** 重置全部筛选（含本地态） */
  function onReset(): void {
    kw.value = ''
    startStr.value = ''
    endStr.value = ''
    resetFilters()
  }
</script>

<style scoped>
  .filter-bar {
    display: flex;
    /* 不换行：由容器查询在窄宽时隐藏次要控件，保证始终单行 */
    flex-wrap: nowrap;
    gap: 10px;
    align-items: center;
  }

  .search-box {
    position: relative;
    flex: 1;
    /* 窄宽下允许收缩，把空间让给日期区间与下拉 */
    min-width: 140px;
  }

  .search-icon {
    position: absolute;
    top: 50%;
    left: 11px;
    color: var(--set-text-placeholder);
    transform: translateY(-50%);
    pointer-events: none;
  }

  .search-input {
    width: 100%;
    height: 36px;
    padding: 0 12px 0 34px;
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

  .date-box {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
    height: 36px;
    padding: 0 10px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .date-input {
    width: 116px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: transparent;
    border: none;
    outline: none;
  }

  .date-sep {
    color: var(--set-text-placeholder);
  }

  .date-icon {
    color: var(--set-text-placeholder);
  }

  .select-box {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    height: 36px;
    padding: 0 28px 0 12px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .select-prefix {
    font-size: 13px;
    color: var(--set-text-secondary);
    white-space: nowrap;
  }

  .select-el {
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: transparent;
    border: none;
    outline: none;
    appearance: none;
  }

  .select-caret {
    position: absolute;
    right: 10px;
    color: var(--set-text-secondary);
    pointer-events: none;
  }

  .spacer {
    flex: 1;
  }

  .tool-btn {
    display: inline-flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 36px;
    padding: 0 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .tool-btn:hover {
    background: var(--set-hover-bg);
  }

  .tool-btn.primary {
    color: var(--set-primary);
    border-color: var(--set-primary);
  }

  .tool-btn.primary:hover {
    background: var(--set-primary-light);
  }

  /* 筛选栏被挤窄时（如双面板同开）：隐藏次要控件保证始终单行，不换行不溢出。
     与 LogTable/LogTableRow/LogOverview 共用 1040px 断点。
     - 模块下拉：整项隐藏（隐藏≠重置，其筛选值仍生效，但模块非高频维度）
     - 前缀文字：级别/状态/模块的 "xxx:" 标签隐藏，仅留下拉本身
     - 重置按钮：文字隐藏、仅留图标，内边距收窄为方形 */
  @container run-log-page (max-width: 1040px) {
    .select-box--module {
      display: none;
    }

    .select-prefix {
      display: none;
    }

    .tool-btn--reset .tool-btn-label {
      display: none;
    }

    .tool-btn--reset {
      padding: 0 10px;
    }
  }
</style>
