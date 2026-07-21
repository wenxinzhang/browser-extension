/**
 * Markdown 渲染
 *
 * 用 markdown-it 渲染消息内容，配 highlight.js 做代码高亮。
 * markdown-it 默认转义 HTML（html: false），从源头避免 XSS 注入。
 */
import MarkdownIt from 'markdown-it'
// 仅引入常用语言子集（约 40 种），避免全量语言包（190+）撑大 bundle
import hljs from 'highlight.js/lib/common'

const md = new MarkdownIt({
  html: false, // 不解析原始 HTML，防止 XSS
  linkify: true,
  breaks: true,
  highlight(code: string, lang: string): string {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(code, { language: lang }).value
      } catch {
        // 高亮失败时回退到转义纯文本
      }
    }
    return md.utils.escapeHtml(code)
  }
})

// 链接强制新标签打开：侧边栏是受限上下文，无 target 的 <a> 点击会尝试在
// 侧栏自身 iframe 内导航并被拦截（表现为"点了没反应"），必须 _blank 才能开新标签。
// rel=noopener noreferrer 防止新页通过 window.opener 反向操纵来源页。
const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  token.attrSet('target', '_blank')
  token.attrSet('rel', 'noopener noreferrer')
  return defaultLinkOpen(tokens, idx, options, env, self)
}

/**
 * 把 Markdown 文本渲染为安全 HTML 字符串
 * @param text Markdown 源文本
 */
export function renderMarkdown(text: string): string {
  return md.render(text)
}
