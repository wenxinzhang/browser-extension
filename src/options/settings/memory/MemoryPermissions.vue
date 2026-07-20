<!--
  权限设置页签
  文件级权限：模型读写/需确认/导出/云端/命中日志 + 风险/敏感级 + 保留期。
  角色/项目为预置枚举占位（无角色/项目系统）；「与全局安全策略联动」为后续，页内诚实标注。
  改动即时保存（updatePermissions / updateFile），错误由页头统一展示。
-->
<template>
  <div class="perms">
    <p class="reserve-note">
      提示：角色/项目为预置占位，「与全局安全策略强制联动」依赖安全策略模块（开发中），当前为文件级策略预置。
      「保留期」进入记忆中心时会按天清理该文件的过期命中日志；记忆内容与审计记录暂不自动淘汰。
    </p>

    <div class="perm-grid">
      <label class="switch-row">
        <input type="checkbox" :checked="p.allowModelRead" @change="patch('allowModelRead', $event)" />
        <span>允许模型读取（注入上下文）</span>
      </label>
      <label class="switch-row">
        <input type="checkbox" :checked="p.allowModelWrite" @change="patch('allowModelWrite', $event)" />
        <span>允许模型写入（自动更新）</span>
      </label>
      <label class="switch-row">
        <input type="checkbox" :checked="p.requireConfirmation" @change="patch('requireConfirmation', $event)" />
        <span>模型写入前需人工确认</span>
      </label>
      <label class="switch-row">
        <input type="checkbox" :checked="p.allowExport" @change="patch('allowExport', $event)" />
        <span>允许导出</span>
      </label>
      <label class="switch-row">
        <input type="checkbox" :checked="p.allowCloudModel" @change="patch('allowCloudModel', $event)" />
        <span>允许云端模型访问</span>
      </label>
      <label class="switch-row">
        <input type="checkbox" :checked="p.recordHitLogs" @change="patch('recordHitLogs', $event)" />
        <span>记录命中日志（用于命中率）</span>
      </label>
    </div>

    <div class="field-grid">
      <label class="field">
        <span class="field-label">风险等级</span>
        <select :value="file.riskLevel" class="field-input" @change="patchFile('riskLevel', $event)">
          <option v-for="r in RISKS" :key="r" :value="r">{{ r }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">敏感级</span>
        <select :value="file.sensitivity" class="field-input" @change="patchFile('sensitivity', $event)">
          <option value="public">公开</option>
          <option value="internal">内部</option>
          <option value="confidential">机密</option>
          <option value="restricted">受限</option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">保留期（天，空=永久）</span>
        <input
          type="number"
          min="0"
          class="field-input"
          :value="file.retentionDays ?? ''"
          @change="patchRetention($event)"
        />
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import type { MemoryFile, MemoryPermission, MemoryRiskLevel, MemorySensitivity } from '../../../core/types'
  import { useMemoryCenter } from './useMemoryCenter'

  const props = defineProps<{
    /** 当前文件 */
    file: MemoryFile
  }>()

  const { updatePermissions, updateFile, selected } = useMemoryCenter()

  /** 风险等级选项 */
  const RISKS: MemoryRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

  /** 当前权限（引用，模板只读展示） */
  const p = computed(() => props.file.permissions)

  /**
   * 串行化写入队列：即时保存基于「执行时」的最新状态而非「点击时」的快照，
   * 且后一次写入排在前一次完成之后，避免快速连续操作因陈旧基底而互相覆盖。
   */
  let queue: Promise<unknown> = Promise.resolve()
  function enqueue(task: () => Promise<void>): void {
    queue = queue.then(task, task)
  }

  /**
   * 取某文件在执行时的最新权限基底：仅当 selected 仍是目标文件时用其最新值，
   * 否则回退到入队时的快照 fallback（防止把 A 的改动写进已切换到的 B）。
   * @param targetId 入队时固定的目标文件 ID
   * @param fallback 入队时的权限快照
   */
  function latestPermissions(targetId: string, fallback: MemoryPermission): MemoryPermission {
    return selected.value?.id === targetId ? selected.value.permissions : fallback
  }

  /** 更新一个布尔权限项（即时保存）：目标 ID 在点击时固定，基底在执行时刷新 */
  function patch(key: keyof MemoryPermission, evt: Event): void {
    const checked = (evt.target as HTMLInputElement).checked
    const targetId = props.file.id
    const snapshot = props.file.permissions
    enqueue(() =>
      updatePermissions(targetId, { ...latestPermissions(targetId, snapshot), [key]: checked })
    )
  }

  /** 更新风险等级/敏感级（即时保存）：目标 ID 在点击时固定 */
  function patchFile(key: 'riskLevel' | 'sensitivity', evt: Event): void {
    const value = (evt.target as HTMLSelectElement).value
    const targetId = props.file.id
    enqueue(() =>
      key === 'riskLevel'
        ? updateFile(targetId, { riskLevel: value as MemoryRiskLevel })
        : updateFile(targetId, { sensitivity: value as MemorySensitivity })
    )
  }

  /** 更新保留期（空串=永久，存 undefined；非法值忽略）：目标 ID 在点击时固定 */
  function patchRetention(evt: Event): void {
    const targetId = props.file.id
    const raw = (evt.target as HTMLInputElement).value.trim()
    if (raw === '') {
      enqueue(() => updateFile(targetId, { retentionDays: undefined }))
      return
    }
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0) return
    enqueue(() => updateFile(targetId, { retentionDays: Math.floor(n) }))
  }
</script>

<style scoped>
  .reserve-note {
    padding: 8px 12px;
    margin: 0 0 16px;
    font-size: 12px;
    line-height: 1.5;
    color: #8a6d00;
    background: #fef9e7;
    border: 1px solid #faecc4;
    border-radius: 8px;
  }

  .perm-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px 16px;
    margin-bottom: 16px;
  }

  .switch-row {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .field-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .field-input {
    padding: 6px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .field-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  @container mem-page (max-width: 720px) {
    .perm-grid,
    .field-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
