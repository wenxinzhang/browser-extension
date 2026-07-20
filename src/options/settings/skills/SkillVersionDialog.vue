<!--
  历史版本弹层（只读列表）
-->
<template>
  <SkillModal :title="`历史版本 · ${skill.name}`" @close="emit('close')">
    <ul v-if="skill.versions.length" class="ver-list">
      <li v-for="(v, i) in skill.versions" :key="v.version + i" class="ver-item">
        <div class="ver-head">
          <span class="ver-tag">{{ v.version }}</span>
          <span v-if="i === 0" class="ver-current">当前</span>
          <span class="ver-time">{{ formatDateTime(v.updatedAt) }}</span>
        </div>
        <p class="ver-note">{{ v.note || '（无说明）' }}</p>
        <p v-if="v.updatedBy" class="ver-by">更新者：{{ v.updatedBy }}</p>
      </li>
    </ul>
    <p v-else class="muted">暂无历史版本。</p>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">关闭</button>
    </template>
  </SkillModal>
</template>

<script setup lang="ts">
  import type { SkillConfig } from '../../../core/types'
  import { formatDateTime } from '../../../core/util/time'
  import SkillModal from './SkillModal.vue'

  defineProps<{ skill: SkillConfig }>()
  const emit = defineEmits<{ close: [] }>()
</script>

<style scoped>
  .ver-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .ver-item {
    padding: 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .ver-head {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .ver-tag {
    font-size: 13px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .ver-current {
    padding: 1px 8px;
    font-size: 11px;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 999px;
  }

  .ver-time {
    margin-left: auto;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .ver-note {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .ver-by {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .muted {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .btn-ghost {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }
</style>
