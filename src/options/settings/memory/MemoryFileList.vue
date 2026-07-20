<!--
  记忆文件列表
  头部：标题 + 新建按钮 + 搜索框；主体：文件项列表（选中高亮）；加载/空态。
  新建走 MemoryCreateDialog（P6），此处通过事件冒泡给页面处理打开。
-->
<template>
  <div class="file-list-card">
    <div class="list-head">
      <span class="list-title">记忆文件</span>
      <button class="new-btn" type="button" @click="$emit('create')">
        <PlusIcon :size="14" />
        <span>新建</span>
      </button>
    </div>

    <div class="search-box">
      <SearchIcon :size="15" class="search-icon" />
      <input
        v-model="search"
        class="search-input"
        type="text"
        placeholder="搜索文件名或内容"
        aria-label="搜索记忆文件"
      />
    </div>

    <p v-if="loading && !loaded" class="hint">加载中…</p>
    <p v-else-if="filtered.length === 0 && search" class="hint">没有匹配「{{ search }}」的文件</p>
    <p v-else-if="files.length === 0" class="hint">暂无记忆文件，点「新建」创建第一个。</p>

    <ul v-else class="file-ul">
      <li v-for="f in filtered" :key="f.id">
        <MemoryFileItem :file="f" :active="f.id === selectedId" @select="select" />
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { useMemoryCenter } from './useMemoryCenter'
  import MemoryFileItem from './MemoryFileItem.vue'
  import { PlusIcon, SearchIcon } from '../../../sidepanel/ui/icons'

  defineEmits<{
    /** 请求打开新建弹层（由页面处理） */
    (e: 'create'): void
  }>()

  const { files, filtered, search, selectedId, loading, loaded, select } = useMemoryCenter()
</script>

<style scoped>
  .file-list-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .list-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .list-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .new-btn {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 5px 10px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 7px;
  }

  .new-btn:hover {
    background: var(--set-primary-hover);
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
    width: 100%;
    padding: 7px 10px 7px 32px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .search-input:focus {
    background: var(--set-card-bg);
    border-color: var(--set-primary);
    outline: none;
  }

  .hint {
    padding: 20px 0;
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .file-ul {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 420px;
    padding: 0;
    margin: 0;
    overflow-y: auto;
    list-style: none;
  }
</style>
