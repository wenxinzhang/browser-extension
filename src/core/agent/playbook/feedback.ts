/**
 * 任务剧本 —— 命中反馈与自动升降权
 *
 * 任务结束后，对本轮被注入的剧本技能记一次「成功/失败」：更新剧本命中统计
 * （hitTotal/hitSuccess/lastHitAt）与技能近 7 日调用/成功/失败计数。命中足够多但
 * 成功率过低的剧本自动停用（回退从零规划），并写一条运行日志标注停用原因。
 *
 * 全程 best-effort，任何读写失败都不影响主任务收尾。纯决策函数（统计累加/停用判定）
 * 导出供单测。
 */
import type { PlaybookBody, SkillConfig, SkillRunLog } from '../../types'
import { successRate } from './match'

/** 自动停用阈值：命中次数下限（不足则样本太小，不停用） */
export const AUTO_DISABLE_MIN_HITS = 3
/** 自动停用阈值：成功率下限（低于则判定为低质剧本） */
export const AUTO_DISABLE_MIN_RATE = 0.5

/**
 * 对剧本正文施加一次命中结果，返回更新后的正文（纯函数）。
 * @param pb 原剧本正文
 * @param success 本轮任务是否成功
 * @param now 命中时间（默认当前）
 */
export function applyOutcome(pb: PlaybookBody, success: boolean, now = Date.now()): PlaybookBody {
  return {
    ...pb,
    hitTotal: pb.hitTotal + 1,
    hitSuccess: pb.hitSuccess + (success ? 1 : 0),
    lastHitAt: now
  }
}

/**
 * 判断施加结果后的剧本是否应自动停用：命中数达下限且成功率低于下限。
 * @param pb 已施加命中结果的剧本正文
 */
export function shouldAutoDisable(pb: PlaybookBody): boolean {
  return pb.hitTotal >= AUTO_DISABLE_MIN_HITS && successRate(pb) < AUTO_DISABLE_MIN_RATE
}

/** 一次命中反馈对某技能计算出的更新计划 */
export interface FeedbackPatch {
  /** 传给 skillService.update 的字段补丁 */
  patch: Partial<SkillConfig>
  /** 是否本次触发了自动停用 */
  autoDisabled: boolean
  /** 停用原因（autoDisabled 时有效） */
  disableReason?: string
}

/**
 * 依据一次命中结果，计算某剧本技能的更新补丁（纯函数）。
 *
 * 累加近 7 日调用/成功/失败计数与剧本命中统计；若施加后满足自动停用条件，
 * 补丁中带上 enabled:false / status:'disabled' 并给出原因。
 * @param skill 被注入的剧本技能（须带 playbook）
 * @param success 本轮任务是否成功
 * @param now 命中时间
 */
export function computeFeedbackPatch(
  skill: SkillConfig,
  success: boolean,
  now = Date.now()
): FeedbackPatch | null {
  if (!skill.playbook) return null
  const nextPlaybook = applyOutcome(skill.playbook, success, now)
  const patch: Partial<SkillConfig> = {
    playbook: nextPlaybook,
    invocationCount7d: skill.invocationCount7d + 1,
    successCount7d: skill.successCount7d + (success ? 1 : 0),
    failureCount7d: skill.failureCount7d + (success ? 0 : 1),
    lastRunAt: new Date(now).toISOString()
  }
  // 已停用的技能理论上不会被注入命中，这里只对启用中的做自动停用判定
  if (skill.enabled && shouldAutoDisable(nextPlaybook)) {
    const rate = Math.round(successRate(nextPlaybook) * 100)
    patch.enabled = false
    patch.status = 'disabled'
    return {
      patch,
      autoDisabled: true,
      disableReason: `命中 ${nextPlaybook.hitTotal} 次成功率仅 ${rate}%，低于阈值 ${Math.round(
        AUTO_DISABLE_MIN_RATE * 100
      )}%，已自动停用以回退从零规划。`
    }
  }
  return { patch, autoDisabled: false }
}

/**
 * 记录一次命中反馈：更新被注入剧本技能的统计，必要时自动停用（best-effort）。
 *
 * 逐个处理 skillIds：读技能 → 计算补丁 → update；自动停用时额外写一条运行日志标注原因。
 * 任何单个失败都吞掉，不影响其余技能与主任务收尾。
 * @param skillIds 本轮被注入的剧本技能 ID（match 返回的 skillIds）
 * @param success 本轮任务是否成功（done=true / failed=false）
 */
export async function recordPlaybookOutcome(skillIds: string[], success: boolean): Promise<void> {
  if (!skillIds || skillIds.length === 0) return
  let svc: typeof import('../../skills/skillService')
  let putSkillLog: typeof import('../../store/db').putSkillLog
  let newId: typeof import('../../util/id').newId
  try {
    svc = await import('../../skills/skillService')
    ;({ putSkillLog } = await import('../../store/db'))
    ;({ newId } = await import('../../util/id'))
  } catch {
    return
  }

  for (const id of skillIds) {
    try {
      const skill = await svc.getById(id)
      // 技能可能已被删除/改类型/移除 playbook：静默跳过
      if (!skill || skill.builtin || !skill.playbook) continue
      const fb = computeFeedbackPatch(skill, success)
      if (!fb) continue
      await svc.update(id, fb.patch)
      // 成功命中且统计更新后，按需触发模型精炼（内部自判触发点，best-effort）。
      // 仅在未被自动停用时尝试：已停用的剧本无需再精炼。
      if (success && !fb.autoDisabled) {
        try {
          const { maybeRefineAfterHit } = await import('./refine')
          await maybeRefineAfterHit(id)
        } catch {
          // 精炼失败不影响反馈主流程
        }
      }
      if (fb.autoDisabled) {
        const log: SkillRunLog = {
          id: newId(),
          skillId: id,
          ranAt: Date.now(),
          agent: 'planner',
          trigger: '自动停用',
          inputSummary: '（剧本自动降权）',
          result: fb.disableReason ?? '成功率过低，已自动停用。',
          status: 'rejected',
          durationMs: 0,
          operator: 'system'
        }
        await putSkillLog(log).catch(() => undefined)
      }
    } catch {
      // 单个技能反馈失败不影响其余
      continue
    }
  }
}
