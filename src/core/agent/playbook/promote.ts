/**
 * 任务剧本 —— 转正（待确认草稿 → 已启用 workflow 技能）
 *
 * 集中「pending → SkillConfig 补丁」的纯转换（toSkillPatch/toCode），供两处复用：
 * - 捕获路径（capture.ts）：同类任务反复成功、命中次数达阈值时自动转正；
 * - 管理台（usePendingPlaybooks.ts）：用户手动点「启用为技能」。
 *
 * 纯函数（toCode/toSkillPatch）无副作用、可单测；promotePending 为落库副作用路径。
 */
import type { PendingPlaybook, SkillConfig } from '../../types'
import { newId } from '../../util/id'

/** 命中这么多次的待确认草稿自动转正为已启用技能 */
export const AUTO_ENABLE_HITS = 3

/**
 * 由意图生成技能标识 slug（中文等非字母数字回退随机，避免与既有 code 冲突）。
 * @param intent 泛化意图
 */
export function toCode(intent: string): string {
  const slug = intent
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return `playbook-${slug || newId().slice(0, 6)}-${newId().slice(0, 4)}`
}

/**
 * 把待确认剧本转成新建技能的字段补丁（workflow 类 + 触发规则 + 剧本正文）。
 * @param p 待确认剧本
 */
export function toSkillPatch(p: PendingPlaybook): Partial<SkillConfig> {
  const name = p.intent.length > 30 ? `${p.intent.slice(0, 30)}…` : p.intent || '任务剧本'
  return {
    name,
    icon: '🎬',
    promptTemplate: '',
    context: 'none',
    code: toCode(p.intent),
    description: p.intent,
    category: 'workflow',
    enabled: true,
    riskLevel: 'L0',
    triggerRules: {
      keywords: p.keywords,
      excludedKeywords: [],
      regexPatterns: [],
      priority: 0,
      autoTrigger: true,
      requireConfirmation: false
    },
    playbook: {
      intent: p.intent,
      planSteps: p.planSteps,
      actionHints: p.actionHints,
      sourceExample: p.sourceExample,
      hitTotal: 0,
      hitSuccess: 0
    }
  }
}

/**
 * 自动转正的质量门槛（纯函数）：关键词与计划步骤都需足够，才把草稿静默转成
 * autoTrigger 正式技能，避免过泛/单薄草稿绕过审阅污染 Planner。手动启用不受此限。
 * @param p 待确认剧本
 */
export function isPromotable(p: PendingPlaybook): boolean {
  return p.keywords.length >= 2 && p.planSteps.length >= 3
}

/**
 * 把一条待确认草稿落为已启用技能并清理草稿（best-effort，绝不抛出）。
 *
 * 幂等要点：create 成功后先把草稿 status 置为 confirmed 再删。这样即便 delete 失败，
 * 残留草稿因 status !== 'pending' 不会再被 dedup 合并、不会二次转正（listPendingPlaybooks
 * 也只返回 pending，UI 不再展示）。建技能失败则原样保留草稿，下次同类成功再试。
 * @param p 待确认剧本
 * @returns 新建的技能；失败为 null
 */
export async function promotePending(p: PendingPlaybook): Promise<SkillConfig | null> {
  try {
    const skillService = await import('../../skills/skillService')
    const { putPendingPlaybook, deletePendingPlaybook } = await import('../../store/db')
    const created = await skillService.create(toSkillPatch(p))
    // 先标记已转正（防 delete 失败导致孤儿草稿被再次合并/重复建技能），再删
    await putPendingPlaybook({ ...p, status: 'confirmed' }).catch(() => undefined)
    await deletePendingPlaybook(p.id).catch(() => undefined)
    return created
  } catch {
    return null
  }
}
