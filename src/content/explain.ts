/**
 * 划词解释 —— 内容脚本
 *
 * 在网页上选中文本后，于选区旁显示「💡 解释」浮标；点击后在 Shadow DOM 浮层里
 * 流式展示解释，并支持在框内继续追问。LLM 调用经后台代理（见 service-worker.ts）。
 *
 * 开关：偏好 explainOnSelection（默认开）。关闭时不显示浮标；storage 变更实时生效。
 * 样式隔离：所有 UI 挂在 Shadow DOM 内，避免与宿主页样式互相污染。
 */
import { renderMarkdown } from '../core/util/markdown'
import { renderCharts, disposeCharts } from './echarts-render'
import {
  EXPLAIN_PORT,
  type ExplainRequest,
  type ExplainResponse,
  type ExplainTurn
} from '../shared/explain-protocol'

/** 偏好 storage key（与 settings.ts 保持一致） */
const PREF_KEY = 'ag_preferences'

/** 触发浮标的最小选中字符数（过短无解释价值） */
const MIN_SELECTION = 2

/** 选中文本上限（防超长选区拖垮请求） */
const MAX_SELECTION = 4000

/** 功能开关（由偏好驱动，storage 变更实时更新） */
let enabled = true

/** 当前浮标元素（宿主 + shadow 根） */
let triggerHost: HTMLElement | null = null

/** 当前解释框元素 */
let panelHost: HTMLElement | null = null

/** 当前会话历史（追问用） */
let history: ExplainTurn[] = []

/** 本轮选区上下文 */
let ctx = { selection: '', title: '', url: '' }

/** 当前端口（每轮请求一个） */
let port: chrome.runtime.Port | null = null

/** 初始化：读取开关、监听偏好变更、绑定选区事件 */
async function init(): Promise<void> {
  try {
    const res = await chrome.storage.local.get(PREF_KEY)
    const prefs = res[PREF_KEY] as { explainOnSelection?: boolean } | undefined
    // 默认开：仅当显式为 false 才关闭
    enabled = prefs?.explainOnSelection !== false
  } catch {
    enabled = true
  }

  // 偏好实时变更（用户在设置里切换开关）
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[PREF_KEY]) return
    const next = changes[PREF_KEY].newValue as { explainOnSelection?: boolean } | undefined
    enabled = next?.explainOnSelection !== false
    if (!enabled) {
      removeTrigger()
      closePanel()
    }
  })

  // 选区变化后显示浮标：mouseup 覆盖鼠标划选；键盘选区较少见，暂不处理
  document.addEventListener('mouseup', onMouseUp, true)
  // 页面滚动或点击空白处时清理浮标
  document.addEventListener('mousedown', onDocMouseDown, true)
}

/** 读取当前选区纯文本（裁剪空白与超长） */
function readSelection(): string {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed) return ''
  const text = sel.toString().trim()
  return text.length > MAX_SELECTION ? text.slice(0, MAX_SELECTION) : text
}

/** 选区矩形（用于定位浮标/面板），无选区返回 null */
function selectionRect(): DOMRect | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const rect = sel.getRangeAt(0).getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return rect
}

/** mouseup：若开关开启且有有效选区，则在选区旁显示浮标 */
function onMouseUp(e: MouseEvent): void {
  if (!enabled) return
  // 点在解释框内部（浮层）不处理
  if (panelHost && e.composedPath().includes(panelHost)) return

  // 延迟到下一帧读取选区：确保浏览器已提交本次选择
  window.setTimeout(() => {
    const text = readSelection()
    if (text.length < MIN_SELECTION) {
      removeTrigger()
      return
    }
    const rect = selectionRect()
    if (!rect) {
      removeTrigger()
      return
    }
    showTrigger(rect, text)
  }, 0)
}

/** 在浮层/浮标之外按下时，收起浮标（不关正在看的解释框） */
function onDocMouseDown(e: MouseEvent): void {
  const path = e.composedPath()
  if (triggerHost && path.includes(triggerHost)) return
  if (panelHost && path.includes(panelHost)) return
  removeTrigger()
}

/** 移除浮标 */
function removeTrigger(): void {
  triggerHost?.remove()
  triggerHost = null
}

/**
 * 在选区旁显示「解释」浮标
 * @param rect 选区矩形（视口坐标）
 * @param text 选中文本
 */
function showTrigger(rect: DOMRect, text: string): void {
  removeTrigger()

  const host = document.createElement('div')
  host.style.cssText =
    'all:initial;position:fixed;z-index:2147483647;'
  // 浮标定位在选区右下角，避开选区本身
  const top = Math.min(rect.bottom + 6, window.innerHeight - 40)
  const left = Math.min(rect.right - 4, window.innerWidth - 80)
  host.style.top = `${Math.max(4, top)}px`
  host.style.left = `${Math.max(4, left)}px`

  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = TRIGGER_CSS
  const btn = document.createElement('button')
  btn.className = 'ag-trigger'
  btn.type = 'button'
  btn.textContent = '💡 解释'
  btn.addEventListener('mousedown', (ev) => ev.preventDefault()) // 防止点击丢失选区
  btn.addEventListener('click', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    openPanel(rect, text)
  })
  shadow.append(style, btn)

  document.body.appendChild(host)
  triggerHost = host
}

/** 关闭解释框，断开端口、清理会话 */
function closePanel(): void {
  disconnectPort()
  disposeCharts()
  panelHost?.remove()
  panelHost = null
  history = []
  ctx = { selection: '', title: '', url: '' }
  document.removeEventListener('keydown', onKeyDown, true)
}

/** 断开当前端口 */
function disconnectPort(): void {
  try {
    port?.disconnect()
  } catch {
    // 忽略
  }
  port = null
}

/** Esc 关闭解释框 */
function onKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') closePanel()
}

/**
 * 打开解释框并发起首轮解释
 * @param rect 选区矩形
 * @param text 选中文本
 */
function openPanel(rect: DOMRect, text: string): void {
  removeTrigger()
  closePanel()

  ctx = { selection: text, title: document.title, url: location.href }
  history = []

  const host = document.createElement('div')
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;'
  // 面板宽 360，定位在选区下方；靠近右/下边缘时回收
  const width = 360
  const left = Math.min(rect.left, window.innerWidth - width - 12)
  const top = Math.min(rect.bottom + 8, window.innerHeight - 220)
  host.style.left = `${Math.max(12, left)}px`
  host.style.top = `${Math.max(12, top)}px`
  host.style.width = `${width}px`

  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = PANEL_CSS
  shadow.append(style, buildPanelDom(shadow))

  document.body.appendChild(host)
  panelHost = host
  document.addEventListener('keydown', onKeyDown, true)

  // 发起首轮解释（followup 空串 → 后台按「解释选中」处理）
  ask('')
}

/**
 * 构建解释框 DOM（挂到传入的 shadow 根）
 * @param shadow shadow 根（用于事件内查询子节点）
 */
function buildPanelDom(shadow: ShadowRoot): HTMLElement {
  const root = document.createElement('div')
  root.className = 'ag-panel'
  root.innerHTML = `
    <div class="ag-head">
      <span class="ag-title">💡 解释</span>
      <button class="ag-close" type="button" aria-label="关闭">✕</button>
    </div>
    <div class="ag-quote"></div>
    <div class="ag-body">${answerBlockHtml('')}</div>
    <form class="ag-ask">
      <input class="ag-input" type="text" placeholder="继续追问…" autocomplete="off" />
      <button class="ag-send" type="submit" aria-label="发送">↵</button>
    </form>
  `
  // 选中原文引用（截断显示）
  const quote = root.querySelector('.ag-quote') as HTMLElement
  quote.textContent = ctx.selection.length > 140 ? `${ctx.selection.slice(0, 140)}…` : ctx.selection

  root.querySelector('.ag-close')!.addEventListener('click', () => closePanel())

  // 表头拖动
  makeDraggable(root.querySelector('.ag-head') as HTMLElement)

  const form = root.querySelector('.ag-ask') as HTMLFormElement
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const input = shadow.querySelector('.ag-input') as HTMLInputElement
    const q = input.value.trim()
    if (!q) return
    input.value = ''
    appendUserBubble(shadow, q)
    ask(q)
  })
  return root
}

/** 一个回答块的 HTML：回答正文 + 底部操作栏（初始隐藏，完成后显示） */
function answerBlockHtml(followup: string): string {
  return `
    <div class="ag-turn" data-followup="${escapeAttr(followup)}">
      <div class="ag-msg ag-answer"></div>
      <div class="ag-actions" hidden>
        <button class="ag-act ag-copy" type="button" title="复制">${ICON_COPY}</button>
        <button class="ag-act ag-regen" type="button" title="重新生成">${ICON_REGEN}</button>
        <button class="ag-act ag-like" type="button" title="赞">${ICON_LIKE}</button>
        <button class="ag-act ag-dislike" type="button" title="踩">${ICON_DISLIKE}</button>
      </div>
    </div>
  `
}

/** 属性值转义（followup 写入 data-*） */
function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** 在正文区追加一条用户追问气泡，并新建一个空的回答块 */
function appendUserBubble(shadow: ShadowRoot, question: string): void {
  const body = shadow.querySelector('.ag-body') as HTMLElement
  const uq = document.createElement('div')
  uq.className = 'ag-msg ag-question'
  uq.textContent = question
  body.appendChild(uq)
  body.insertAdjacentHTML('beforeend', answerBlockHtml(question))
  body.scrollTop = body.scrollHeight
}

/**
 * 发起一轮解释/追问：连接后台端口，流式把增量写入最后一个回答气泡
 * @param followup 追问内容（首轮为空串）
 */
function ask(followup: string): void {
  const shadow = panelHost?.shadowRoot
  if (!shadow) return
  const turns = shadow.querySelectorAll('.ag-turn')
  const turn = turns[turns.length - 1] as HTMLElement | undefined
  const target = turn?.querySelector('.ag-answer') as HTMLElement | undefined
  if (!turn || !target) return

  // 重新生成前的残留：清空正文、重置操作栏状态
  target.classList.remove('ag-error')
  target.classList.add('ag-loading')
  target.textContent = '思考中…'
  const actions = turn.querySelector('.ag-actions') as HTMLElement
  actions.hidden = true
  let raw = ''

  disconnectPort()
  try {
    port = chrome.runtime.connect({ name: EXPLAIN_PORT })
  } catch {
    target.classList.remove('ag-loading')
    target.textContent = '无法连接后台，请重试。'
    return
  }

  port.onMessage.addListener((msg: ExplainResponse) => {
    if (msg.type === 'delta') {
      if (!raw) target.classList.remove('ag-loading')
      raw += msg.content
      target.innerHTML = renderMarkdown(raw)
      scrollBody(shadow)
    } else if (msg.type === 'done') {
      // 空响应兜底：无任何增量时清掉「思考中…」占位
      if (!raw) {
        target.classList.remove('ag-loading')
        target.textContent = '（没有返回内容）'
      }
      // 回答已完整，渲染其中的 echarts 图表（流式期间 JSON 不完整，故仅在此处理）
      renderCharts(target)
      // 记入历史供后续追问
      const q = followup || '请解释上面选中的文本。'
      history.push({ role: 'user', content: q }, { role: 'assistant', content: raw })
      // 显示并绑定操作栏
      bindActions(shadow, turn, raw)
      disconnectPort()
    } else if (msg.type === 'error') {
      target.classList.remove('ag-loading')
      target.classList.add('ag-error')
      target.textContent = msg.message
      disconnectPort()
    }
  })
  port.onDisconnect.addListener(() => {
    if (target.classList.contains('ag-loading')) {
      target.classList.remove('ag-loading')
      target.textContent = '连接已断开，请重试。'
    }
  })

  const req: ExplainRequest = {
    type: 'ask',
    selection: ctx.selection,
    title: ctx.title,
    url: ctx.url,
    history: [...history],
    followup
  }
  port.postMessage(req)
}

/** 正文滚到底 */
function scrollBody(shadow: ShadowRoot): void {
  const body = shadow.querySelector('.ag-body') as HTMLElement | null
  if (body) body.scrollTop = body.scrollHeight
}

/**
 * 让面板可通过表头拖动（按住表头移动整个 host）
 * @param handle 拖动把手（表头）
 */
function makeDraggable(handle: HTMLElement): void {
  handle.addEventListener('mousedown', (e) => {
    // 点在关闭按钮上不触发拖动
    if ((e.target as HTMLElement).closest('.ag-close')) return
    if (!panelHost) return
    e.preventDefault()

    const rect = panelHost.getBoundingClientRect()
    const offsetX = e.clientX - rect.left
    const offsetY = e.clientY - rect.top

    const onMove = (ev: MouseEvent): void => {
      if (!panelHost) return
      // 约束在视口内，留 8px 边距
      const maxLeft = window.innerWidth - rect.width - 8
      const maxTop = window.innerHeight - 40
      const left = Math.min(Math.max(8, ev.clientX - offsetX), Math.max(8, maxLeft))
      const top = Math.min(Math.max(8, ev.clientY - offsetY), Math.max(8, maxTop))
      panelHost.style.left = `${left}px`
      panelHost.style.top = `${top}px`
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove, true)
      document.removeEventListener('mouseup', onUp, true)
    }
    document.addEventListener('mousemove', onMove, true)
    document.addEventListener('mouseup', onUp, true)
  })
  // 视觉提示：可拖动
  handle.style.cursor = 'move'
}

/**
 * 显示并绑定某轮回答的操作栏（复制/重新生成/赞/踩）
 * @param shadow shadow 根
 * @param turn 该轮容器
 * @param raw 该轮回答的原始 markdown（复制用）
 */
function bindActions(shadow: ShadowRoot, turn: HTMLElement, raw: string): void {
  const actions = turn.querySelector('.ag-actions') as HTMLElement
  actions.hidden = false

  const copyBtn = actions.querySelector('.ag-copy') as HTMLButtonElement
  const regenBtn = actions.querySelector('.ag-regen') as HTMLButtonElement
  const likeBtn = actions.querySelector('.ag-like') as HTMLButtonElement
  const dislikeBtn = actions.querySelector('.ag-dislike') as HTMLButtonElement

  // 复制：优先 clipboard API，失败回退 execCommand
  copyBtn.onclick = () => {
    void copyText(raw).then((ok) => {
      copyBtn.classList.toggle('ag-ok', ok)
      window.setTimeout(() => copyBtn.classList.remove('ag-ok'), 1200)
    })
  }

  // 重新生成：仅最后一轮可用（会重跑该轮请求）
  regenBtn.onclick = () => {
    const turns = shadow.querySelectorAll('.ag-turn')
    if (turns[turns.length - 1] !== turn) return
    // 回退该轮历史（user + assistant 各一条），再以相同 followup 重跑
    history.splice(-2, 2)
    const followup = turn.getAttribute('data-followup') ?? ''
    ask(followup)
  }

  // 赞/踩：互斥切换（纯前端反馈）
  likeBtn.onclick = () => {
    likeBtn.classList.toggle('ag-on')
    dislikeBtn.classList.remove('ag-on')
  }
  dislikeBtn.onclick = () => {
    dislikeBtn.classList.toggle('ag-on')
    likeBtn.classList.remove('ag-on')
  }
}

/** 复制文本到剪贴板，返回是否成功 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.cssText = 'position:fixed;opacity:0;'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

/** 16px 线性图标（currentColor 描边） */
const ICON_COPY =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'
const ICON_REGEN =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>'
const ICON_LIKE =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>'
const ICON_DISLIKE =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>'

/** 浮标样式（Shadow DOM 内，与宿主页隔离） */
const TRIGGER_CSS = `
.ag-trigger {
  all: initial;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  font: 500 12px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif;
  color: #fff;
  cursor: pointer;
  background: #2f6fed;
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
  user-select: none;
}
.ag-trigger:hover { background: #2559c9; }
`

/** 解释框样式（Shadow DOM 内） */
const PANEL_CSS = `
.ag-panel {
  display: flex;
  flex-direction: column;
  max-height: 460px;
  overflow: hidden;
  font: 13px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif;
  color: #1f2328;
  background: #fff;
  border: 1px solid #e2e5ea;
  border-radius: 14px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.16);
}
.ag-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  user-select: none;
}
.ag-title { font-weight: 600; }
.ag-close {
  all: initial;
  padding: 2px 6px;
  font: 13px system-ui;
  color: #656d76;
  cursor: pointer;
  border-radius: 4px;
}
.ag-close:hover { background: #f3f4f6; }
.ag-quote {
  margin: 0 14px 4px;
  padding: 8px 12px;
  color: #57606a;
  background: #f6f8fa;
  border-left: 3px solid #d0d7de;
  border-radius: 0 6px 6px 0;
  font-size: 12px;
  max-height: 56px;
  overflow: hidden;
}
.ag-body {
  flex: 1;
  min-height: 40px;
  padding: 10px 12px;
  overflow-y: auto;
}
.ag-msg { margin: 0 0 8px; word-wrap: break-word; }
.ag-msg:last-child { margin-bottom: 0; }
.ag-question {
  padding: 6px 10px;
  color: #1f2328;
  background: #eef2ff;
  border-radius: 8px;
}
.ag-answer :first-child { margin-top: 0; }
.ag-answer :last-child { margin-bottom: 0; }
.ag-answer p { margin: 0 0 8px; }
.ag-answer ul, .ag-answer ol { margin: 0 0 8px; padding-left: 20px; }
.ag-answer pre {
  padding: 8px;
  overflow-x: auto;
  background: #f6f8fa;
  border-radius: 6px;
}
.ag-answer code { font-family: ui-monospace, monospace; font-size: 12px; }
.ag-answer table {
  border-collapse: collapse;
  width: 100%;
  margin: 0 0 8px;
  font-size: 12px;
  display: block;
  overflow-x: auto;
}
.ag-answer th, .ag-answer td {
  padding: 5px 9px;
  border: 1px solid #d0d7de;
  text-align: left;
  white-space: nowrap;
}
.ag-answer th { background: #f6f8fa; font-weight: 600; }
.ag-answer tr:nth-child(2n) td { background: #f6f8fa; }
.ag-chart {
  width: 100%;
  height: 240px;
  margin: 0 0 8px;
}
.ag-chart-error {
  margin: 0 0 8px;
  padding: 8px;
  color: #cf222e;
  background: #fff0f0;
  border-radius: 6px;
  font-size: 12px;
}
.ag-loading { color: #8b949e; }
.ag-error { color: #cf222e; }
.ag-turn { margin: 0 0 10px; }
.ag-turn:last-child { margin-bottom: 0; }
.ag-actions {
  display: flex;
  gap: 2px;
  margin-top: 6px;
}
.ag-act {
  all: initial;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: #656d76;
  cursor: pointer;
  border-radius: 6px;
}
.ag-act:hover { color: #1f2328; background: #f3f4f6; }
.ag-act.ag-on { color: #2f6fed; background: #eef2ff; }
.ag-copy.ag-ok { color: #1a7f37; }
.ag-ask {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  border-top: 1px solid #eaeef2;
}
.ag-input {
  flex: 1;
  height: 30px;
  padding: 0 10px;
  font: 13px system-ui;
  color: #1f2328;
  background: #fff;
  border: 1px solid #d0d7de;
  border-radius: 6px;
}
.ag-input:focus { border-color: #2f6fed; outline: none; }
.ag-send {
  all: initial;
  width: 34px;
  height: 30px;
  color: #fff;
  text-align: center;
  cursor: pointer;
  background: #2f6fed;
  border-radius: 6px;
}
.ag-send:hover { background: #2559c9; }
`

// 初始化：读取开关并监听变更、绑定选区事件
void init()
