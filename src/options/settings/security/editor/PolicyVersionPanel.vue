<!--
  编辑器·版本记录页签
  列出该策略的版本快照（保存即生成新版本）；可恢复到历史版本（二次确认）。
  恢复以历史快照创建新版本，不覆盖历史。
-->
<template>
  <div class="versions">
    <p v-if="!policyId" class="tip">保存策略后，版本记录将显示在这里。</p>
    <template v-else>
      <p class="tip">每次保存都会生成一个版本快照。恢复历史版本会以该快照创建新版本，不会覆盖历史。</p>
      <div v-if="loading" class="state">加载中…</div>
      <div v-else-if="versions.length === 0" class="state">暂无版本记录</div>
      <ul v-else class="list">
        <li v-for="v in versions" :key="v.id" class="item">
          <div class="body">
            <div class="row1">
              <span class="ver">{{ v.version }}</span>
              <span class="summary">{{ v.summary }}</span>
            </div>
            <div class="meta">{{ v.operator }} · {{ formatDateTime(v.createdAt) }}</div>
          </div>
          <button class="restore" type="button" :disabled="restoring" @click="onRestore(v.id, v.version)">
            恢复
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue'
  import type { SecurityPolicyVersion } from '../../../../core/types'
  import { formatDateTime } from '../../../../core/util/time'
  import * as policyService from '../../../../core/security/policyRuleService'

  const props = defineProps<{ policyId: string | null }>()
  const emit = defineEmits<{ restored: [name: string] }>()

  const versions = ref<SecurityPolicyVersion[]>([])
  const loading = ref(false)
  const restoring = ref(false)

  /** 载入版本记录 */
  async function load(): Promise<void> {
    if (!props.policyId) {
      versions.value = []
      return
    }
    loading.value = true
    try {
      versions.value = await policyService.getVersions(props.policyId)
    } finally {
      loading.value = false
    }
  }

  watch(() => props.policyId, load, { immediate: true })

  /** 恢复到某版本（二次确认） */
  async function onRestore(versionId: string, versionLabel: string): Promise<void> {
    if (!props.policyId) return
    if (!window.confirm(`确定恢复到版本 ${versionLabel}？将以该快照创建一个新版本。`)) return
    restoring.value = true
    try {
      const restored = await policyService.restoreVersion(props.policyId, versionId)
      await load()
      emit('restored', restored.name)
    } finally {
      restoring.value = false
    }
  }
</script>

<style scoped>
  .versions {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .tip {
    padding: 10px 12px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 8px;
  }

  .state {
    padding: 32px 8px;
    font-size: 13px;
    color: var(--set-text-placeholder);
    text-align: center;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 8px;
    border-bottom: 1px solid var(--set-border);
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  .row1 {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .ver {
    padding: 1px 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-radius: 6px;
  }

  .summary {
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .meta {
    margin-top: 3px;
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .restore {
    flex-shrink: 0;
    height: 30px;
    padding: 0 14px;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .restore:hover:not(:disabled) {
    background: var(--set-primary-light);
  }

  .restore:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
