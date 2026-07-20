<!--
  列表分页
  显示总条数、上下页、页码与每页条数。前端分页，数据来自 useSkillsAdmin。
-->
<template>
  <div v-if="filtered.length > 0" class="pagination">
    <span class="total">共 {{ filtered.length }} 条</span>

    <div class="pager">
      <button class="page-btn" type="button" :disabled="page <= 1" @click="goPage(page - 1)">
        <ChevronLeftIcon :size="16" />
      </button>
      <button
        v-for="p in pageList"
        :key="p"
        class="page-num"
        :class="{ active: p === page }"
        type="button"
        @click="goPage(p)"
      >
        {{ p }}
      </button>
      <button
        class="page-btn"
        type="button"
        :disabled="page >= totalPages"
        @click="goPage(page + 1)"
      >
        <ChevronRightIcon :size="16" />
      </button>
    </div>

    <label class="size-box">
      每页
      <select v-model.number="pageSize" class="size-select" aria-label="每页条数" @change="goPage(1)">
        <option :value="10">10</option>
        <option :value="20">20</option>
        <option :value="50">50</option>
      </select>
      条
    </label>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { ChevronLeftIcon, ChevronRightIcon } from '../../../sidepanel/ui/icons'

  const { filtered, page, pageSize, totalPages, goPage } = useSkillsAdmin()

  /** 页码列表（简单全列，页数多时最多显示当前附近） */
  const pageList = computed<number[]>(() => {
    const n = totalPages.value
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1)
    const set = new Set([1, n, page.value, page.value - 1, page.value + 1])
    return [...set].filter((p) => p >= 1 && p <= n).sort((a, b) => a - b)
  })
</script>

<style scoped>
  .pagination {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: flex-end;
    padding: 4px 2px;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .total {
    margin-right: auto;
  }

  .pager {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .page-btn,
  .page-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 30px;
    padding: 0 6px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .page-btn:disabled {
    color: var(--set-text-placeholder);
    cursor: not-allowed;
  }

  .page-num.active {
    color: #fff;
    background: var(--set-primary);
    border-color: var(--set-primary);
  }

  .size-select {
    height: 30px;
    padding: 0 6px;
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }
</style>
