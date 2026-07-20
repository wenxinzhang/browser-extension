/**
 * MCP 连接管理 composable
 *
 * 管理远程 MCP server 的配置（增删改）与连接生命周期：连接时动态申请 host 权限、
 * 握手、列举工具并注册进工具中心；断开时注销其工具。连接状态供 UI 展示。
 */
import { ref, reactive } from 'vue'
import type { McpServerConfig } from '../../core/types'
import { getMcpServers, saveMcpServers } from '../../core/store/settings'
import { McpClient } from '../../core/mcp/client'
import { registerMcpTools, unregisterMcpTools } from '../../core/mcp/adapter'
import { toFriendlyMessage } from '../../core/util/errors'
import { newId } from '../../core/util/id'

/** 单个 server 的连接状态 */
export interface ConnState {
  state: 'disconnected' | 'connecting' | 'connected' | 'error'
  /** 已注册工具数（连接成功时） */
  toolCount?: number
  /** 错误信息（连接失败时） */
  error?: string
}

/** server 配置列表（响应式） */
const servers = ref<McpServerConfig[]>([])
/** serverId → 连接状态（响应式） */
const conn = reactive<Record<string, ConnState>>({})
/** serverId → 活跃客户端（非响应式） */
const clients = new Map<string, McpClient>()
/** 是否已加载 */
const loaded = ref(false)
/** 操作错误 */
const error = ref<string | null>(null)

/**
 * 确保拥有目标 URL 源的 host 权限，缺失时向用户申请
 * @param url 目标 URL
 * @throws 用户拒绝时
 */
async function ensureHostPermission(url: string): Promise<void> {
  const origin = `${new URL(url).origin}/*`
  const has = await chrome.permissions.contains({ origins: [origin] })
  if (has) return
  const granted = await chrome.permissions.request({ origins: [origin] })
  if (!granted) throw new Error('未获得访问该 MCP 域名的权限')
}

/** 加载 server 配置，并自动连接已启用的 server */
async function load(): Promise<void> {
  try {
    error.value = null
    servers.value = await getMcpServers()
    for (const s of servers.value) {
      if (!conn[s.id]) conn[s.id] = { state: 'disconnected' }
    }
  } catch (e) {
    error.value = (e as Error)?.message ?? '加载失败'
  }
  loaded.value = true
  // 自动连接已启用项（不阻塞加载）
  for (const s of servers.value) if (s.enabled) void connect(s.id)
}

/** 持久化当前 server 列表 */
async function persist(): Promise<void> {
  await saveMcpServers(servers.value)
}

/** 新增一条 server 配置 */
async function addServer(): Promise<void> {
  const s: McpServerConfig = { id: newId(), name: '新 MCP Server', url: '', headers: {}, enabled: false }
  servers.value = [...servers.value, s]
  conn[s.id] = { state: 'disconnected' }
  await persist()
}

/**
 * 更新一条 server 配置（改动 url/headers 后需重连才生效）
 * @param id server ID
 * @param patch 局部字段
 */
async function updateServer(id: string, patch: Partial<McpServerConfig>): Promise<void> {
  servers.value = servers.value.map((s) => (s.id === id ? { ...s, ...patch } : s))
  await persist()
}

/**
 * 删除一条 server 配置（先断开）
 * @param id server ID
 */
async function removeServer(id: string): Promise<void> {
  await disconnect(id)
  servers.value = servers.value.filter((s) => s.id !== id)
  delete conn[id]
  await persist()
}

/**
 * 连接一个 server：申请权限 → 握手 → 列举工具 → 注册
 * @param id server ID
 */
async function connect(id: string): Promise<void> {
  const config = servers.value.find((s) => s.id === id)
  if (!config) return
  if (!config.url.trim()) {
    conn[id] = { state: 'error', error: '未填写 URL' }
    return
  }
  conn[id] = { state: 'connecting' }
  try {
    await ensureHostPermission(config.url)
    const client = new McpClient(config)
    await client.initialize()
    const infos = await client.listTools()
    const count = registerMcpTools(config, client, infos)
    clients.set(id, client)
    conn[id] = { state: 'connected', toolCount: count }
  } catch (e) {
    conn[id] = { state: 'error', error: toFriendlyMessage(e, '连接 MCP') }
  }
}

/**
 * 断开一个 server：注销其工具、清理客户端
 * @param id server ID
 */
async function disconnect(id: string): Promise<void> {
  const config = servers.value.find((s) => s.id === id)
  if (config) unregisterMcpTools(config)
  clients.delete(id)
  conn[id] = { state: 'disconnected' }
}

/** MCP 连接管理 composable */
export function useMcp() {
  return { servers, conn, loaded, error, load, addServer, updateServer, removeServer, connect, disconnect }
}
