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

/**
 * 把 Markdown 文本渲染为安全 HTML 字符串
 * @param text Markdown 源文本
 */
export function renderMarkdown(text: string): string {
  return md.render(text)
}
