<!--
  运行日志分页
  左：共 N 条；中：上一页 / 页码（多页时省略号）/ 下一页；右：每页条数。
  前端分页，数据来自 useRunLogs。
-->
<template>
  <div class="pagination">
    <span class="total">共 {{ filtered.length.toLocaleString() }} 条</span>

    <div class="pager">
      <button class="page-btn" type="button" :disabled="page <= 1" @click="goPage(page - 1)">
        <ChevronLeftIcon :size="16" />
      </button>
      <template v-for="(p, i) in pageList" :key="i">
        <span v-if="p === '…'" class="page-gap">…</span>
        <button
          v-else
          class="page-num"
          :class="{ active: p === page }"
          type="button"
          @click="goPage(p as number)"
        >
          {{ p }}
        </button>
      </template>
      <button class="page-btn" type="button" :disabled="page >= totalPages" @click="goPage(page + 1)">
        <ChevronRightIcon :size="16" />
      </button>
    </div>

    <label class="size-box">
      <select
        class="size-select"
        aria-label="每页条数"
        :value="pageSize"
        @change="onSizeChange"
      >
        <option :value="10">10 条/页</option>
        <option :value="20">20 条/页</option>
        <option :value="50">50 条/页</option>
        <option :value="100">100 条/页</option>
      </select>
    </label>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useRunLogs } from './useRunLogs'
  import { ChevronLeftIcon, ChevronRightIcon } from '../../../sidepanel/ui/icons'

  const { filtered, page, pageSize, totalPages, goPage, setPageSize } = useRunLogs()

  /** 页码列表（含省略号）：首页、末页、当前页 ±1，其余用 '…' 折叠 */
  const pageList = computed<(number | '…')[]>(() => {
    const n = totalPages.value
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1)
    const nums = new Set<number>([1, n, page.value, page.value - 1, page.value + 1])
    const sorted = [...nums].filter((p) => p >= 1 && p <= n).sort((a, b) => a - b)
    // 相邻页码间距 >1 处插入省略号
    const out: (number | '…')[] = []
    let prev = 0
    for (const p of sorted) {
      if (prev && p - prev > 1) out.push('…')
      out.push(p)
      prev = p
    }
    return out
  })

  function onSizeChange(e: Event): void {
    setPageSize(Number((e.target as HTMLSelectElement).value))
  }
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

  .page-gap {
    min-width: 20px;
    text-align: center;
    color: var(--set-text-placeholder);
  }

  .size-select {
    height: 30px;
    padding: 0 6px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }
</style>
