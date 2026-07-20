<!--
  模型列表面板（左栏）
  头部标题 + 添加模型按钮；模型卡列表；底部"共 X 个模型"。
  选中项与草稿态由 useModelSettings 管理。
-->
<template>
  <section class="list-panel">
    <div class="panel-head">
      <h2 class="panel-title">模型列表</h2>
      <button class="add-btn" type="button" @click="onAdd">
        <PlusIcon :size="16" />
        <span>添加模型</span>
      </button>
    </div>

    <p v-if="models.length === 0" class="empty-hint">还没有模型，点「添加模型」开始配置。</p>

    <div class="list-scroll">
      <ModelListItem
        v-for="m in models"
        :key="m.id"
        :model="m"
        :selected="m.id === selectedId"
        :is-primary="m.id === primaryId"
        @select="onSelect(m.id)"
        @remove="onRemove(m)"
        @set-primary="onSetPrimary(m.id)"
      />
    </div>

    <div class="panel-foot">共 {{ models.length }} 个模型</div>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { ModelConfig } from '../../core/types'
  import { useModels } from '../../sidepanel/composables/useModels'
  import { useModelSettings } from '../../sidepanel/composables/useModelSettings'
  import { resolveActiveModel } from '../../core/store/settings'
  import ModelListItem from './ModelListItem.vue'
  import { PlusIcon } from '../../sidepanel/ui/icons'

  const { models, activeModelId, setActiveModel } = useModels()
  const { selectedId, isDirty, select, addAndSelect } = useModelSettings()

  /**
   * 当前生效模型的 id，用于给列表标「主用模型」。
   * 跟随统一兜底链 resolveActiveModel（activeModelId → primary → 首个），
   * 与侧栏模型选择器的勾选项同源，避免设置页标签与侧栏选择不同步。
   */
  const primaryId = computed(() => resolveActiveModel(models.value, activeModelId.value)?.id ?? null)

  const emit = defineEmits<{
    /** 请求切换选中前，若有未保存改动需上层确认 */
    (e: 'guard-switch', proceed: () => void): void
    /** 请求删除某模型，交上层弹确认框（删除为破坏性操作，必须二次确认） */
    (e: 'request-delete', model: ModelConfig): void
    /** 轻提示（设为主用成功/失败），交上层用统一 toast 展示 */
    (e: 'notify', text: string, kind: 'ok' | 'err'): void
  }>()

  /** 选中模型（有未保存改动时先请上层确认） */
  function onSelect(id: string): void {
    if (id === selectedId.value) return
    if (isDirty.value) {
      emit('guard-switch', () => select(id))
    } else {
      select(id)
    }
  }

  /** 添加模型（有未保存改动时先请上层确认） */
  function onAdd(): void {
    if (isDirty.value) {
      emit('guard-switch', () => void addAndSelect())
    } else {
      void addAndSelect()
    }
  }

  /** 请求删除某模型：不直接删，交上层弹确认框 */
  function onRemove(model: ModelConfig): void {
    emit('request-delete', model)
  }

  /**
   * 设为主用：写入 activeModelId（与侧栏模型选择器同一操作、同一数据源）。
   * 不涉及当前编辑草稿，纯偏好写入。按 setActiveModel 的返回值如实提示
   * （用返回值而非共享 error ref，避免并发写库时被别路结果串扰误判）。
   * 成功后 primaryId 自动重算，主用标签即时移到该卡；写库失败时不谎报成功
   * （乐观更新已移动标签，此提示让用户知晓需重试）。
   * @param id 目标模型 ID
   */
  async function onSetPrimary(id: string): Promise<void> {
    const model = models.value.find((m) => m.id === id)
    const ok = await setActiveModel(id)
    if (!ok) emit('notify', '设为主用失败，请重试', 'err')
    else emit('notify', model ? `已将「${model.name || '未命名模型'}」设为主用模型` : '已设为主用模型', 'ok')
  }
</script>

<style scoped>
  .list-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 20px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .panel-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .add-btn {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 8px 12px;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-primary);
    border-radius: 8px;
  }

  .add-btn:hover {
    background: var(--set-primary-light);
  }

  .empty-hint {
    padding: 24px 0;
    font-size: 13px;
    color: var(--set-text-placeholder);
    text-align: center;
  }

  .list-scroll {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
  }

  .panel-foot {
    padding-top: 14px;
    margin-top: 14px;
    font-size: 12px;
    color: var(--set-text-placeholder);
    text-align: center;
    border-top: 1px solid var(--set-border);
  }
</style>
