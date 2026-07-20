<!--
  运行日志表格
  表头 + 当前页数据行；空态与加载态。行点击/查看详情向上 emit。
-->
<template>
  <div class="log-table-wrap">
    <table class="log-table">
      <thead>
        <tr>
          <th class="col-time">时间</th>
          <th class="col-agent">智能体</th>
          <th class="col-type">类型</th>
          <th class="col-summary">内容摘要</th>
          <th class="col-status">状态</th>
          <th class="col-duration">耗时</th>
          <th class="col-action">操作</th>
        </tr>
      </thead>
      <tbody>
        <LogTableRow v-for="log in paged" :key="log.id" :log="log" @detail="$emit('detail', $event)" />
      </tbody>
    </table>

    <!-- 加载态 -->
    <div v-if="loading && !loaded" class="table-state">正在加载运行日志…</div>
    <!-- 空态 -->
    <div v-else-if="paged.length === 0" class="table-state">
      <BoxIcon :size="28" />
      <p>没有符合条件的日志</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useRunLogs } from './useRunLogs'
  import LogTableRow from './LogTableRow.vue'
  import { BoxIcon } from '../../../sidepanel/ui/icons'

  defineEmits<{ (e: 'detail', id: string): void }>()

  const { paged, loading, loaded } = useRunLogs()
</script>

<style scoped>
  .log-table-wrap {
    flex: 1;
    min-width: 0;
    /* 横向溢出时滚动而非裁切（窄宽度下保住最右侧"操作"列可见可点）；圆角仍由本容器裁剪 */
    overflow-x: auto;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .log-table {
    width: 100%;
    /* 窄宽度下折行前先横向滚动（配合 wrap 的 overflow-x），保住最右"操作"列可见 */
    min-width: 720px;
    border-collapse: collapse;
  }

  thead th {
    padding: 12px 14px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
    text-align: left;
    white-space: nowrap;
    background: var(--set-page-bg);
  }

  .table-state {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    padding: 56px 16px;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .table-state p {
    margin: 0;
  }

  /* 窄内容宽度降列：隐藏最宽且可省略的「内容摘要」列（完整内容在详情抽屉可看），
     并去掉 720 的 min-width 让其余列铺满，避免表格溢出被右侧裁切。
     断点与策略表 security-page 1040 对齐（联动 run-log-page 容器实际宽度）。 */
  @container run-log-page (max-width: 1040px) {
    .log-table {
      min-width: 0;
    }

    .col-summary {
      display: none;
    }
  }
</style>
