<!--
  MCP Server 管理分区（P5）
  设置页内：增删改远程 MCP server（名称/URL/请求头）+ 连接状态 + 连接/断开。
-->
<template>
  <section class="settings-section">
    <div class="section-head">
      <h2 class="section-title">MCP Server</h2>
      <button class="add-btn" type="button" @click="onAdd">+ 添加 Server</button>
    </div>

    <p class="section-desc">接入远程 HTTP/SSE MCP server，其工具将并入智能体可调用的工具。</p>

    <p v-if="error" class="error-bar" role="alert">{{ error }}</p>

    <p v-if="loaded && servers.length === 0" class="empty-hint">
      还没有 MCP Server。点「添加 Server」填入远程地址。
    </p>

    <ul v-if="servers.length" class="mcp-list">
      <li v-for="s in servers" :key="s.id" class="mcp-card">
        <div class="mcp-card-head">
          <input
            class="field-input"
            :value="s.name"
            placeholder="Server 名称"
            aria-label="名称"
            @input="edit(s.id, { name: ($event.target as HTMLInputElement).value })"
          />
          <span class="status" :class="statusClass(s.id)">{{ statusText(s.id) }}</span>
        </div>

        <input
          class="field-input"
          :value="s.url"
          placeholder="https://example.com/mcp"
          aria-label="URL"
          @input="edit(s.id, { url: ($event.target as HTMLInputElement).value })"
        />

        <textarea
          class="field-input hdr-input"
          rows="2"
          :value="headersText(s)"
          placeholder="请求头，每行一个：Authorization: Bearer xxx"
          aria-label="请求头"
          @change="onHeaders(s.id, ($event.target as HTMLTextAreaElement).value)"
        ></textarea>

        <div class="mcp-actions">
          <button
            v-if="conn[s.id]?.state !== 'connected'"
            class="conn-btn"
            type="button"
            :disabled="conn[s.id]?.state === 'connecting'"
            @click="connect(s.id)"
          >
            {{ conn[s.id]?.state === 'connecting' ? '连接中…' : '连接' }}
          </button>
          <button v-else class="conn-btn disconnect" type="button" @click="disconnect(s.id)">断开</button>
          <button class="del-btn" type="button" @click="onRemove(s.id)">删除</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
  import { onMounted } from 'vue'
  import type { McpServerConfig } from '../../core/types'
  import { useMcp } from '../composables/useMcp'

  const { servers, conn, loaded, error, load, addServer, updateServer, removeServer, connect, disconnect } =
    useMcp()

  onMounted(load)

  /** 添加 server */
  async function onAdd(): Promise<void> {
    await addServer()
  }

  /** 编辑 server 字段 */
  async function edit(id: string, patch: Partial<McpServerConfig>): Promise<void> {
    await updateServer(id, patch)
  }

  /** 删除 server（二次确认） */
  async function onRemove(id: string): Promise<void> {
    if (window.confirm('确定删除该 MCP Server？')) await removeServer(id)
  }

  /** 把 headers 对象转为「Key: Value」多行文本 */
  function headersText(s: McpServerConfig): string {
    return Object.entries(s.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n')
  }

  /** 解析「Key: Value」多行文本为 headers 对象并保存 */
  async function onHeaders(id: string, text: string): Promise<void> {
    const headers: Record<string, string> = {}
    for (const line of text.split('\n')) {
      const idx = line.indexOf(':')
      if (idx <= 0) continue
      const key = line.slice(0, idx).trim()
      const val = line.slice(idx + 1).trim()
      if (key) headers[key] = val
    }
    await edit(id, { headers })
  }

  /** 连接状态文案 */
  function statusText(id: string): string {
    const c = conn[id]
    if (!c || c.state === 'disconnected') return '未连接'
    if (c.state === 'connecting') return '连接中'
    if (c.state === 'connected') return `已连接 · ${c.toolCount ?? 0} 个工具`
    return c.error ? `失败：${c.error}` : '失败'
  }

  /** 连接状态样式类 */
  function statusClass(id: string): string {
    return conn[id]?.state ?? 'disconnected'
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

  .mcp-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .mcp-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-card);
  }

  .mcp-card-head {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .mcp-card-head .field-input {
    flex: 1;
  }

  .status {
    flex-shrink: 0;
    padding: 3px 8px;
    font-size: 11px;
    border-radius: 999px;
  }

  .status.disconnected {
    color: var(--ag-text-secondary);
    background: var(--ag-page-bg);
  }

  .status.connecting {
    color: var(--ag-primary);
    background: var(--ag-primary-light);
  }

  .status.connected {
    color: #16a34a;
    background: #f0fdf4;
  }

  .status.error {
    color: var(--ag-danger);
    background: #fef2f2;
  }

  .field-input {
    width: 100%;
    padding: 7px 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--ag-text-primary);
    background: var(--ag-page-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-input);
  }

  .field-input:focus {
    background: var(--ag-card-bg);
    border-color: var(--ag-primary);
    outline: none;
  }

  .hdr-input {
    line-height: 1.5;
    resize: vertical;
  }

  .mcp-actions {
    display: flex;
    gap: 6px;
  }

  .conn-btn {
    padding: 6px 14px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: var(--ag-primary);
    border: none;
    border-radius: var(--ag-radius-btn);
  }

  .conn-btn:disabled {
    cursor: default;
    background: var(--ag-text-placeholder);
  }

  .conn-btn.disconnect {
    color: var(--ag-text-primary);
    background: var(--ag-page-bg);
    border: 1px solid var(--ag-border-strong);
  }

  .del-btn {
    padding: 6px 10px;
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
</style>
