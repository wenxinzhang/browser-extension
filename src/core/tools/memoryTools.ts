/**
 * 记忆维护工具
 *
 * 让智能体主动维护自己的长期记忆文件（记忆中心 MemoryFile 体系）：
 * - update_memory：改写并保存 user.md（用户信息/习惯）或 soul.md（智能体自身身份/经验）
 *
 * 策略（见需求决策）：
 * - 直写 + 版本留痕：走 saveContent，自动存历史版本可回滚，不进待确认队列。
 * - 模型自己改写合并：工具要求传入「整篇新内容」，由模型读取已注入的当前内容后去重、
 *   精简、合并再整体写回，从而保证 user.md / soul.md 不无限膨胀。
 *
 * 权限：仅当目标文件 permissions.allowModelWrite 为真才允许写；否则返回错误并提示去
 * 「权限设置」开启。soul.md 默认禁止上云（allowCloudModel:false），但写入是本地存储
 * 操作，不受该限制影响。
 */
import type { Tool, ToolResult } from '../types'
import { listFiles, saveContent } from '../memory/memoryService'

/** 允许智能体维护的记忆文件名白名单（仅这两个是"自维护"语义文件） */
const WRITABLE_FILES = ['user.md', 'soul.md'] as const

/** update_memory 的入参 schema */
const UPDATE_MEMORY_PARAMS = {
  type: 'object',
  properties: {
    file: {
      type: 'string',
      enum: [...WRITABLE_FILES],
      description: '要更新的记忆文件：user.md=用户信息与习惯；soul.md=智能体自身身份与经验。'
    },
    content: {
      type: 'string',
      description:
        '整篇新内容（Markdown）。必须是在当前文件内容基础上「去重、精简、合并」后的完整版本，而非追加片段——工具会整体覆盖写入。'
    },
    summary: {
      type: 'string',
      description: '一句话变更说明（可选），如"新增用户昵称：福星"。'
    }
  },
  required: ['file', 'content']
}

/** 智能体维护长期记忆文件 */
const updateMemoryTool: Tool = {
  name: 'update_memory',
  description:
    '更新长期记忆文件（user.md 记录用户信息与习惯；soul.md 记录你自己的身份与经验）。' +
    '当从对话中得知值得长期记住的用户事实/偏好，或需要调整你自身设定时调用。' +
    '注意：请先阅读系统提示里已注入的该文件当前内容，在其基础上去重、精简、合并后' +
    '传入「整篇新内容」（工具会整体覆盖，不是追加）。两个文件都应保持简洁，不要冗长堆积。',
  parameters: UPDATE_MEMORY_PARAMS,
  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const file = String(args.file ?? '').trim()
    const content = typeof args.content === 'string' ? args.content : ''
    const summary = typeof args.summary === 'string' ? args.summary.trim() : ''

    if (!WRITABLE_FILES.includes(file as (typeof WRITABLE_FILES)[number])) {
      return {
        content: `不支持写入「${file || '(空)'}」。只能更新：${WRITABLE_FILES.join('、')}。`,
        isError: true
      }
    }
    if (!content.trim()) {
      return { content: '新内容为空，已拒绝写入（不会用空内容覆盖记忆文件）。', isError: true }
    }

    try {
      const files = await listFiles()
      const target = files.find((f) => f.name === file)
      if (!target) {
        return { content: `记忆文件「${file}」不存在。`, isError: true }
      }
      if (!target.enabled) {
        return { content: `记忆文件「${file}」当前已停用，未写入。可在「记忆中心」重新启用后再试。`, isError: true }
      }
      if (!target.permissions.allowModelWrite) {
        return {
          content: `记忆文件「${file}」未开启"允许模型写入"，已拒绝。可在「记忆中心 → ${file} → 权限设置」中开启后再试。`,
          isError: true
        }
      }

      const saved = await saveContent(target.id, content, summary || `智能体更新 ${file}`)
      return {
        content: `已更新记忆文件「${file}」（版本 ${saved.currentVersion}）。${summary ? '变更：' + summary : ''}`,
        card: {
          kind: 'generic',
          title: file,
          subtitle: summary || '记忆已更新',
          status: `已保存 ${saved.currentVersion}`
        }
      }
    } catch (e) {
      // saveContent 会做内容安全校验（如含疑似密钥会抛 MemoryValidationError），如实回传
      return { content: `写入记忆失败：${(e as Error)?.message ?? '未知错误'}`, isError: true }
    }
  }
}

/** 记忆维护工具集合 */
export const memoryTools: Tool[] = [updateMemoryTool]
