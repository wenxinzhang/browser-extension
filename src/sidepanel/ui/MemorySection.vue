<!--
  记忆管理分区（P3）
  设置页内：自动抽取开关 + 长期记忆条目的增删改 + 一键清空。
-->
<template>
  <section class="settings-section">
    <div class="section-head">
      <h2 class="section-title">记忆管理</h2>
      <div class="section-actions">
        <button class="add-btn" type="button" @click="onAdd">+ 添加记忆</button>
      </div>
    </div>

    <p class="section-desc">跨会话记住你的偏好与稳定事实，仅存本地。对话中可自动抽取，也可手动增删改。</p>

    <label class="switch-row">
      <input type="checkbox" :checked="autoExtract" @change="onToggleAuto" />
      <span>对话中自动抽取记忆</span>
    </label>

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <p v-if="loaded && memory.length === 0" class="empty-hint">
      还没有记忆。对话到一定轮次会自动抽取，或点「添加记忆」手动录入。
    </p>

    <ul v-if="memory.length" class="mem-list">
      <li v-for="m in memory" :key="m.id" class="mem-card">
        <textarea
          class="mem-input"
          rows="2"
          :value="m.content"
          @change="onEdit(m.id, ($event.target as HTMLTextAreaElement).value)"
        ></textarea>
        <div class="mem-foot">
          <span class="mem-time">{{ formatTime(m.createdAt) }}</span>
          <button class="del-btn" type="button" @click="onRemove(m.id)">删除</button>
        </div>
      </li>
    </ul>

    <button v-if="memory.length" class="clear-btn" type="button" @click="onClear">清空全部记忆</button>
  </section>
</template>

<script setup lang="ts">
  import { onMounted } from 'vue'
  import { useMemory } from '../composables/useMemory'

  const { memory, autoExtract, loaded, error, load, addBlank, editContent, remove, clearAll, setAutoExtract } =
    useMemory()

  onMounted(load)

  /** 添加一条空记忆 */
  async function onAdd(): Promise<void> {
    await addBlank()
  }

  /** 编辑记忆内容 */
  async function onEdit(id: string, content: string): Promise<void> {
    await editContent(id, content)
  }

  /** 删除记忆（二次确认） */
  async function onRemove(id: string): Promise<void> {
    if (window.confirm('确定删除这条记忆？')) await remove(id)
  }

  /** 清空全部记忆（二次确认，防误触） */
  async function onClear(): Promise<void> {
    if (window.confirm('确定清空全部记忆？该操作不可撤销。')) await clearAll()
  }

  /** 切换自动抽取开关 */
  async function onToggleAuto(e: Event): Promise<void> {
    await setAutoExtract((e.target as HTMLInputElement).checked)
  }

  /** 格式化时间戳为简短日期 */
  function formatTime(ts: number): string {
    const d = new Date(ts)
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
</script>

<style scoped>
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .section-title {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--ag-text-primary);
  }

  .section-desc {
    margin: 0 0 12px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--ag-text-secondary);
  }

  .add-btn {
    padding: 6px 12px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--ag-primary);
    border: none;
    border-radius: var(--ag-radius-btn);
  }

  .add-btn:hover {
    background: var(--ag-primary-hover);
  }

  .switch-row {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
    font-size: 13px;
    color: var(--ag-text-primary);
    cursor: pointer;
  }

  .empty-hint {
    padding: 24px 0;
    font-size: 13px;
    color: var(--ag-text-secondary);
    text-align: center;
  }

  .error-bar {
    padding: 8px 12px;
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--ag-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: var(--ag-radius-input);
  }

  .mem-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    margin: 0 0 12px;
    list-style: none;
  }

  .mem-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
  }

  .mem-input {
    width: 100%;
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.5;
    color: var(--ag-text-primary);
    resize: vertical;
    background: var(--ag-page-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-input);
  }

  .mem-input:focus {
    background: var(--ag-card-bg);
    border-color: var(--ag-primary);
    outline: none;
  }

  .mem-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .mem-time {
    font-size: 11px;
    color: var(--ag-text-placeholder);
  }

  .del-btn {
    padding: 4px 10px;
    font-size: 12px;
    color: var(--ag-danger);
    cursor: pointer;
    background: none;
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-btn);
  }

  .del-btn:hover {
    background: var(--ag-page-bg);
  }

  .clear-btn {
    padding: 6px 12px;
    font-size: 12px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-btn);
  }

  .clear-btn:hover {
    color: var(--ag-danger);
    border-color: var(--ag-danger);
  }
</style>
