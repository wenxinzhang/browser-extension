<!--
  技能列表表格
  表头 + 行；含加载/空/错误三态。选中与启停通过事件委托给 useSkillsAdmin。
-->
<template>
  <div class="table-wrap">
    <table class="skill-table">
      <thead>
        <tr>
          <th class="col-name" scope="col">技能</th>
          <th class="col-type" scope="col">类型</th>
          <th class="col-caps" scope="col">绑定能力</th>
          <th class="col-version" scope="col">版本</th>
          <th class="col-run" scope="col">最近运行</th>
          <th class="col-ops" scope="col">启用</th>
        </tr>
      </thead>
      <tbody>
        <SkillTableRow
          v-for="(s, idx) in paged"
          :key="s.id"
          :skill="s"
          :selected="s.id === selectedId"
          :drop-up="paged.length > 2 && idx >= paged.length - 2"
          @select="select"
          @toggle="onToggle"
          @edit="emit('edit', $event)"
          @delete="emit('delete', $event)"
        />
      </tbody>
    </table>

    <!-- 加载态 -->
    <div v-if="loading && !loaded" class="state-box">正在加载技能…</div>
    <!-- 空态 -->
    <div v-else-if="paged.length === 0" class="state-box">
      <p class="state-title">没有符合条件的技能</p>
      <p class="state-desc">调整筛选条件，或新建一个技能。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useSkillsAdmin } from './useSkillsAdmin'
  import SkillTableRow from './SkillTableRow.vue'

  const emit = defineEmits<{ edit: [id: string]; delete: [id: string] }>()

  const { paged, selectedId, loading, loaded, select, setEnabled } = useSkillsAdmin()

  /** 行内启停开关 */
  async function onToggle(id: string, enabled: boolean): Promise<void> {
    await setEnabled(id, enabled)
  }
</script>

<style scoped>
  .table-wrap {
    container-type: inline-size;
    container-name: skill-table;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
    overflow: hidden;
  }

  /* 固定布局：列宽只由下方百分比决定，与每页内容无关，
     杜绝翻页时列宽跳变、窄列逐字竖排、末列被挤出裁切。 */
  .skill-table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
  }

  /* 操作列内是固定像素控件（开关36+间距8+更多26+内边距24≈94px），用固定列宽，
     任意表宽下都恒定够宽、不被百分比压缩溢出。
     技能名称列用 width:auto —— fixed 布局下 auto 列会独吞「固定/百分比列分配后」的
     全部剩余空间，因此次要列被容器查询隐藏时，腾出的宽度全部归到名称列（而非按比例
     分摊给包含右对齐控件的操作列，导致名称被截断、开关左侧留大片空白）。
     其余次要列用百分比，隐藏后其占比自然让给 auto 的名称列。 */
  .col-name {
    width: auto;
  }

  .col-type {
    width: 13%;
  }

  .col-caps {
    width: 23%;
  }

  .col-version {
    width: 10%;
  }

  .col-run {
    width: 14%;
  }

  .col-ops {
    width: 96px;
  }

  .skill-table thead th {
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

  /* 中间列表列被侧边栏挤窄时：按优先级从低到高逐步隐藏次要列，
     始终保留「技能 / 启用」，把宽度让给技能名称列。
     表头与行（SkillTableRow）使用同名 class，容器查询在两处一致生效。
     隐藏风险/状态两列后仍保持原断点：容器宽度不随列数变化，
     挤压时（约 370–380px）依次隐藏 最近运行/版本/类型/绑定能力。 */
  @container skill-table (max-width: 620px) {
    .col-run {
      display: none;
    }
  }

  @container skill-table (max-width: 520px) {
    .col-version {
      display: none;
    }
  }

  @container skill-table (max-width: 450px) {
    .col-type {
      display: none;
    }
  }

  @container skill-table (max-width: 390px) {
    .col-caps {
      display: none;
    }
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
