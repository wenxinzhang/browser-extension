<!--
  停用/删除影响确认弹层
  删除工具前提示引用该工具的技能列表；有依赖时确认后才继续删除，无依赖则提示可安全删除。
-->
<template>
  <ToolModal title="停用/删除影响确认" @close="emit('close')">
    <div class="dep">
      <template v-if="deps.length">
        <p class="dep-desc">
          以下技能引用了工具「{{ tool.name }}」，删除后这些技能可能无法正常运行：
        </p>
        <ul class="dep-list">
          <li v-for="d in deps" :key="d.skillId" class="dep-item">{{ d.skillName }}</li>
        </ul>
      </template>
      <p v-else class="dep-safe">无技能引用此工具，可安全删除。</p>
    </div>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">取消</button>
      <button class="btn-danger" type="button" @click="emit('confirm')">仍然删除</button>
    </template>
  </ToolModal>
</template>

<script setup lang="ts">
  import type { ToolConfig } from '../../../core/types'
  import ToolModal from './ToolModal.vue'

  defineProps<{ tool: ToolConfig; deps: { skillId: string; skillName: string }[] }>()
  const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<style scoped>
  .dep {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .dep-desc {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-secondary);
  }

  .dep-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .dep-item {
    padding: 10px 12px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .dep-safe {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--set-text-secondary);
  }

  .btn-ghost,
  .btn-danger {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-danger {
    color: #fff;
    background: var(--set-danger);
    border: none;
  }
</style>
