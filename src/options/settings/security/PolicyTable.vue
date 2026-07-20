<!--
  策略表格
  表头 + 当前页数据行；空态与加载态。行的编辑/复制/删除向上 emit。
-->
<template>
  <div class="policy-table-wrap">
    <table class="policy-table">
      <thead>
        <tr>
          <th class="col-name">策略名称</th>
          <th class="col-scope">适用范围</th>
          <th class="col-type">策略类型</th>
          <th class="col-status">状态</th>
          <th class="col-priority">生效优先级</th>
          <th class="col-updated">更新时间</th>
          <th class="col-ops">操作</th>
        </tr>
      </thead>
      <tbody>
        <PolicyTableRow
          v-for="(p, idx) in paged"
          :key="p.id"
          :policy="p"
          :drop-up="paged.length > 2 && idx >= paged.length - 2"
          @edit="$emit('edit', $event)"
          @copy="$emit('copy', $event)"
          @remove="$emit('remove', $event)"
        />
      </tbody>
    </table>

    <!-- 加载态 -->
    <div v-if="loading && !loaded" class="table-state">正在加载安全策略…</div>
    <!-- 空态 -->
    <div v-else-if="paged.length === 0" class="table-state">
      <BoxIcon :size="28" />
      <p>该分类下暂无策略，点击「新建策略」创建</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useSecurityPolicies } from './useSecurityPolicies'
  import PolicyTableRow from './PolicyTableRow.vue'
  import { BoxIcon } from '../../../sidepanel/ui/icons'

  defineEmits<{
    (e: 'edit', id: string): void
    (e: 'copy', id: string): void
    (e: 'remove', id: string): void
  }>()

  const { paged, loading, loaded } = useSecurityPolicies()
</script>

<style scoped>
  .policy-table-wrap {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .policy-table {
    width: 100%;
    min-width: 760px;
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

  /* 窄内容宽度降列：优先隐藏「适用范围」「更新时间」，保住策略/类型/状态/优先级/操作等主列，
     避免只能横向滚动（与页面 security-page 容器实际宽度联动） */
  @container security-page (max-width: 1040px) {
    .policy-table {
      min-width: 0;
    }

    .col-scope,
    .col-type,
    .col-updated {
      display: none;
    }
  }
</style>
