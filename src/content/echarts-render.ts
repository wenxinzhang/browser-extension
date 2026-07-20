/**
 * 解释框内的 ECharts 渲染
 *
 * 模型可在回答里输出 ```echarts 代码块（内容为 ECharts option 的 JSON）。
 * 回答完成后扫描这些代码块，把它们替换为渲染好的图表容器。
 *
 * echarts 体积较大（整包约 1MB）。内容脚本注入在每个页面，故用动态 import 懒加载：
 * 仅当页面里真的出现图表代码块时才下载 echarts 分包。
 *
 * 安全：option JSON 来自模型输出（可能受不可信页面内容影响）。echarts 对字符串形式的
 * formatter 走 innerHTML 渲染（tooltip 等），会成为 XSS 入口，且本脚本运行在有扩展特权的
 * 内容脚本世界。故 setOption 前深度剥离所有字符串 formatter，仅保留纯数据字段。
 */

// echarts 实例类型（懒加载，故用最小结构描述）
type EChartsInstance = {
  setOption: (o: unknown) => void
  resize: () => void
  dispose: () => void
  getDom: () => HTMLElement | undefined
}
type EChartsModule = { init: (el: HTMLElement, theme?: unknown, opts?: unknown) => EChartsInstance }

// 已渲染的实例，用于统一销毁；每次渲染前顺带回收 DOM 已脱离的实例，避免内存泄漏
const instances = new Set<EChartsInstance>()
// 懒加载的模块缓存（同一页面多次渲染只加载一次）
let modPromise: Promise<EChartsModule> | null = null

function loadECharts(): Promise<EChartsModule> {
  if (!modPromise) {
    // 整包引入以支持模型可能输出的任意图表类型；作为独立分包按需加载
    modPromise = import('echarts') as unknown as Promise<EChartsModule>
  }
  return modPromise
}

// 只放行画基础图表（柱/线/饼/散点/雷达）所需的顶层字段。
// 有意剔除 toolbox（dataView.lang/title 走 innerHTML）、graphic（可注入元素）等含注入 sink 的字段。
const ALLOWED_TOP_KEYS = new Set([
  'series', 'xAxis', 'yAxis', 'radiusAxis', 'angleAxis', 'radar', 'polar',
  'legend', 'tooltip', 'grid', 'color', 'backgroundColor', 'title', 'dataset', 'textStyle'
])

// 无论层级，一律剥离这些字符串字段：
// formatter → echarts 对字符串 formatter 走 innerHTML；link/sublink/target/subtarget → 可注入 javascript: URL。
const UNSAFE_STRING_KEYS = new Set(['formatter', 'link', 'sublink', 'target', 'subtarget'])

/**
 * 深度剥离危险字符串字段（innerHTML / URL sink）。
 * 数据驱动的图表不依赖这些字段（缺省渲染会安全转义数值），故直接删除最稳妥。
 * @param node 任意 option 子树（原地修改）
 */
function stripUnsafe(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(stripUnsafe)
    return
  }
  if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>
    for (const key of Object.keys(obj)) {
      if (UNSAFE_STRING_KEYS.has(key) && typeof obj[key] === 'string') {
        delete obj[key]
      } else {
        stripUnsafe(obj[key])
      }
    }
  }
}

/**
 * 净化模型输出的 option：先按白名单只保留基础图表字段（剔除 toolbox/graphic 等注入面），
 * 再深度剥离危险字符串字段。非对象返回 null。
 * @param parsed JSON.parse 得到的原始值
 */
function sanitizeOption(parsed: unknown): Record<string, unknown> | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const src = parsed as Record<string, unknown>
  const safe: Record<string, unknown> = {}
  for (const key of Object.keys(src)) {
    if (ALLOWED_TOP_KEYS.has(key)) safe[key] = src[key]
  }
  stripUnsafe(safe)
  return safe
}

/** 回收 DOM 已脱离文档的图表实例（重新生成/追问会替换旧内容，旧实例即变孤儿） */
function pruneDetached(): void {
  for (const c of instances) {
    const dom = c.getDom?.()
    if (!dom || !dom.isConnected) {
      try {
        c.dispose()
      } catch {
        // 忽略销毁异常
      }
      instances.delete(c)
    }
  }
}

/**
 * 扫描容器内的 ```echarts 代码块并渲染为图表
 * @param container 回答正文元素
 */
export function renderCharts(container: HTMLElement): void {
  // 先回收上一轮（重新生成/追问）留下的孤儿实例
  pruneDetached()

  // markdown-it 高亮后结构为 <pre><code class="language-echarts">…</code></pre>
  const blocks = container.querySelectorAll('pre > code.language-echarts')
  if (blocks.length === 0) return

  blocks.forEach((code) => {
    const pre = code.parentElement as HTMLElement | null
    // 仅处理未标记过的（解析失败的 <pre> 会保留在原地，避免重复解析）
    if (!pre || pre.dataset.agChart) return

    const raw = code.textContent ?? ''
    let option: Record<string, unknown> | null
    try {
      option = sanitizeOption(JSON.parse(raw))
    } catch {
      pre.dataset.agChart = 'error'
      return
    }
    // 非对象 option（如顶层是数组/数字）净化后为 null：保留原代码块
    if (!option) {
      pre.dataset.agChart = 'error'
      return
    }

    // 用图表容器替换 <pre>
    const box = document.createElement('div')
    box.className = 'ag-chart'
    pre.replaceWith(box)

    loadECharts()
      .then((echarts) => {
        // 异步加载期间面板可能已关闭或内容已被重置：容器已脱离文档则放弃，不创建实例
        if (!box.isConnected) return
        const chart = echarts.init(box)
        try {
          chart.setOption(option)
        } catch {
          // option 结构非法：销毁实例并回退为错误提示
          chart.dispose()
          box.className = 'ag-chart-error'
          box.textContent = '图表渲染失败'
          return
        }
        instances.add(chart)
      })
      .catch(() => {
        box.className = 'ag-chart-error'
        box.textContent = '图表渲染失败'
      })
  })
}

/** 销毁所有图表实例（面板关闭时调用） */
export function disposeCharts(): void {
  instances.forEach((c) => {
    try {
      c.dispose()
    } catch {
      // 忽略销毁异常
    }
  })
  instances.clear()
}
