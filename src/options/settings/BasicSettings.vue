<!--
  基础设置：通用偏好（最大步数、危险动作确认、划词解释、主题）。
  从旧 OptionsApp 的"通用偏好"分区迁移而来，逻辑复用 usePreferences。
-->
<template>
  <section class="basic-settings">
    <header class="page-head">
      <h1 class="page-title">基础设置</h1>
      <p class="page-desc">调整任务执行与界面的通用偏好</p>
    </header>

    <div class="card">
      <label class="field">
        <span class="field-label">任务最大步数</span>
        <input class="field-input" type="number" min="1" :value="prefs?.maxSteps" @change="onMaxSteps($event)" />
      </label>

      <label class="field-row">
        <input type="checkbox" :checked="prefs?.confirmDangerousActions" @change="update({ confirmDangerousActions: checked($event) })" />
        <span>执行高风险操作（提交/下单/删除）前需要我确认</span>
      </label>

      <label class="field-row">
        <input type="checkbox" :checked="prefs?.explainOnSelection ?? true" @change="update({ explainOnSelection: checked($event) })" />
        <span>网页划词解释：选中文本后显示「解释」浮标</span>
      </label>

      <label class="field">
        <span class="field-label">界面主题</span>
        <select class="field-input" :value="prefs?.theme" @change="update({ theme: val($event) as Preferences['theme'] })">
          <option value="system">跟随系统</option>
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </select>
      </label>

      <p v-if="prefError" class="error-bar" role="alert">{{ prefError }}</p>
    </div>

    <!-- Skills 本地存储：技能文件包落盘目录配置（双通道镜像） -->
    <SkillsStorageCard />
  </section>
</template>

<script setup lang="ts">
  import { onMounted } from 'vue'
  import type { Preferences } from '../../core/types'
  import { usePreferences } from '../../sidepanel/composables/usePreferences'
  import SkillsStorageCard from './skills/SkillsStorageCard.vue'

  const { prefs, error: prefError, load: loadPrefs, update } = usePreferences()

  onMounted(loadPrefs)

  /** 取输入/选择框的值 */
  function val(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value
  }

  /** 取勾选框状态 */
  function checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked
  }

  /** 更新最大步数（下限 1） */
  async function onMaxSteps(e: Event): Promise<void> {
    const n = Math.max(1, Math.floor(Number(val(e)) || 1))
    await update({ maxSteps: n })
  }
</script>

<style scoped>
  .page-head {
    margin-bottom: 24px;
  }

  .page-title {
    margin: 0;
    font-size: 28px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .page-desc {
    margin: 8px 0 0;
    font-size: 14px;
    color: var(--set-text-secondary);
  }

  .card {
    max-width: 640px;
    padding: 24px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 18px;
  }

  .field-row {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-bottom: 18px;
    font-size: 14px;
    color: var(--set-text-primary);
  }

  .field-label {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .field-input {
    width: 100%;
    height: 42px;
    padding: 0 12px;
    font-size: 14px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .field-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .error-bar {
    padding: 8px 12px;
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }
</style>
