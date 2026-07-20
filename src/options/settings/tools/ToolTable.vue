<!--
  工具列表表格
  表头 + 行；含加载/空三态。选中与启停通过事件委托给 useToolsAdmin，
  编辑/删除/测试/日志转发给页面处理。
-->
<template>
  <div class="table-wrap">
    <table class="tool-table">
      <thead>
        <tr>
          <th class="col-name">工具</th>
          <th class="col-type">类型</th>
          <th class="col-desc">描述</th>
          <th class="col-risk">风险</th>
          <th class="col-status">状态</th>
          <th class="col-ops">启用</th>
        </tr>
      </thead>
      <tbody>
        <ToolTableRow
          v-for="(t, idx) in paged"
          :key="t.id"
          :tool="t"
          :selected="t.id === selectedId"
          :drop-up="paged.length > 2 && idx >= paged.length - 2"
          @select="select"
          @toggle="onToggle"
          @edit="emit('edit', $event)"
          @delete="emit('delete', $event)"
          @test="emit('test', $event)"
          @logs="emit('logs', $event)"
        />
      </tbody>
    </table>

    <!-- 加载态 -->
    <div v-if="loading && !loaded" class="state-box">正在加载工具…</div>
    <!-- 空态 -->
    <div v-else-if="paged.length === 0" class="state-box">
      <p class="state-title">没有符合条件的工具</p>
      <p class="state-desc">调整筛选条件，或新建一个工具。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useToolsAdmin } from './useToolsAdmin'
  import ToolTableRow from './ToolTableRow.vue'

  const emit = defineEmits<{
    edit: [id: string]
    delete: [id: string]
    test: [id: string]
    logs: [id: string]
  }>()

  const { paged, selectedId, loading, loaded, select, setEnabled } = useToolsAdmin()

  /** 行内启停开关 */
  async function onToggle(id: string, enabled: boolean): Promise<void> {
    await setEnabled(id, enabled)
  }
</script>

<style scoped>
  .table-wrap {
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
    /* 极窄容器（< min-width）时横向滚动兜底，而非裁掉右侧操作列 */
    overflow: auto hidden;
  }

  .tool-table {
    width: 100%;
    /* 固定布局：列宽由下方显式宽度决定，内容超出走各自的省略/换行，绝不撑破容器 */
    table-layout: fixed;
    /* 极窄下不再压缩到不可读：低于此宽度改为横向滚动兜底 */
    min-width: 460px;
    border-collapse: collapse;
  }

  /* 列宽分配：名称与描述两列（均未设宽度）均分剩余空间，其余列按内容给足固定宽度 */
  .col-type {
    width: 96px;
  }

  .col-risk {
    width: 60px;
  }

  .col-status {
    width: 80px;
  }

  /* 96px = 开关36 + gap8 + 更多26 = 70 内容 + 左右 padding 24，留 2px 余量 */
  .col-ops {
    width: 96px;
  }

  .tool-table thead th {
    padding: 10px 12px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-text-secondary);
    text-align: left;
    white-space: nowrap;
    background: var(--set-page-bg);
    border-bottom: 1px solid var(--set-border);
  }

  .col-ops {
    text-align: right;
  }

  .state-box {
    padding: 40px 16px;
    text-align: center;
    color: var(--set-text-secondary);
  }

  .state-title {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .state-desc {
    margin: 0;
    font-size: 13px;
  }
</style>
