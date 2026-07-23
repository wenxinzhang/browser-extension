<!--
  HUB 导入弹层
  展示 HUB 目录（mock）中的可安装技能，一键安装到「已安装」。
  已安装的条目（code 已存在）显示「已安装」且禁用。安装经 importPackage 整包落库。
-->
<template>
  <SkillModal title="HUB 导入" @close="emit('close')">
    <div class="hub">
      <p class="hub-hint">从技能 HUB 选择并安装技能。安装后可在「已安装」中启停与编辑。</p>

      <p v-if="err" class="error">{{ err }}</p>

      <ul class="hub-list">
        <li v-for="item in HUB_CATALOG" :key="item.code" class="hub-item">
          <span class="item-icon">{{ item.icon }}</span>
          <div class="item-body">
            <div class="item-line">
              <span class="item-name">{{ item.name }}</span>
              <span class="item-code">{{ item.code }}</span>
              <span class="item-ver">{{ item.version }}</span>
            </div>
            <p class="item-desc">{{ item.description }}</p>
          </div>
          <button
            class="item-btn"
            type="button"
            :disabled="isInstalled(item.code) || busyCode === item.code"
            @click="install(item)"
          >
            {{ btnLabel(item.code) }}
          </button>
        </li>
      </ul>
    </div>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">完成</button>
    </template>
  </SkillModal>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { HUB_CATALOG, buildHubPackage, type HubCatalogItem } from '../../../core/skills/hubCatalog'
  import SkillModal from './SkillModal.vue'

  const emit = defineEmits<{ close: []; installed: [name: string] }>()
  const { all, importPackage, error } = useSkillsAdmin()

  const busyCode = ref<string | null>(null)
  const err = ref<string | null>(null)

  /** 已安装的 code 集合（用于禁用「安装」） */
  const installedCodes = computed(() => new Set(all.value.map((s) => s.code)))

  /** 该 code 是否已安装 */
  function isInstalled(code: string): boolean {
    return installedCodes.value.has(code)
  }

  /** 按钮文案 */
  function btnLabel(code: string): string {
    if (busyCode.value === code) return '安装中…'
    return isInstalled(code) ? '已安装' : '安装'
  }

  /** 安装一个 HUB 技能 */
  async function install(item: HubCatalogItem): Promise<void> {
    if (isInstalled(item.code) || busyCode.value) return
    busyCode.value = item.code
    err.value = null
    try {
      const saved = await importPackage(buildHubPackage(item))
      if (saved) emit('installed', saved.name)
      else err.value = error.value ?? '安装失败，请重试'
    } finally {
      busyCode.value = null
    }
  }
</script>

<style scoped>
  .hub {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .hub-hint {
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .error {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fdeeee;
    border-radius: 8px;
  }

  .hub-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .hub-item {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 12px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .item-icon {
    flex-shrink: 0;
    font-size: 22px;
  }

  .item-body {
    flex: 1;
    min-width: 0;
  }

  .item-line {
    display: flex;
    gap: 8px;
    align-items: baseline;
    min-width: 0;
  }

  .item-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .item-code {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .item-ver {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .item-desc {
    margin: 4px 0 0;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .item-btn {
    flex-shrink: 0;
    height: 32px;
    padding: 0 16px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .item-btn:hover:not(:disabled) {
    background: var(--set-primary-hover);
  }

  .item-btn:disabled {
    color: var(--set-text-secondary);
    cursor: not-allowed;
    background: var(--set-border);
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
