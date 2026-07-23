<!--
  技能卡片网格（卡片视图）
  与 SkillTable 平级：同数据（paged）、同事件、同三态（加载/空）。仅呈现形态不同（网格卡片）。
-->
<template>
  <div class="card-grid-wrap">
    <div v-if="paged.length > 0" class="card-grid">
      <SkillCard
        v-for="s in paged"
        :key="s.id"
        :skill="s"
        :selected="s.id === selectedId"
        @select="emit('view', $event)"
        @toggle="onToggle"
        @edit="emit('edit', $event)"
        @test="emit('test', $event)"
        @versions="emit('versions', $event)"
        @delete="emit('delete', $event)"
      />
    </div>

    <!-- 加载态 -->
    <div v-if="loading && !loaded" class="state-box">正在加载技能…</div>
    <!-- 空态 -->
    <div v-else-if="paged.length === 0" class="state-box">
      <p class="state-title">没有符合条件的技能</p>
      <p class="state-desc">调整筛选条件，或导入一个技能。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useSkillsAdmin } from './useSkillsAdmin'
  import SkillCard from './SkillCard.vue'

  const emit = defineEmits<{
    view: [id: string]
    edit: [id: string]
    test: [id: string]
    versions: [id: string]
    delete: [id: string]
  }>()

  const { paged, selectedId, loading, loaded, setEnabled } = useSkillsAdmin()

  /** 卡片内启停开关 */
  async function onToggle(id: string, enabled: boolean): Promise<void> {
    await setEnabled(id, enabled)
  }
</script>

<style scoped>
  .card-grid-wrap {
    container-type: inline-size;
    container-name: card-grid;
  }

  .card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 16px;
  }

  .state-box {
    padding: 40px 16px;
    text-align: center;
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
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
