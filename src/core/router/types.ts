/**
 * 意图路由类型
 *
 * 把一次用户输入分发到四条车道之一：纯聊天 / 知识库检索 / 网页检索 / 智能体任务。
 * 分类器、路由编排与 UI 徽标共享此定义。
 */

/** 四条车道 */
export type Route = 'chat' | 'knowledge' | 'web' | 'agent'

/** 路由决策来源：分类器判定 / 用户命令指定 / 兜底降级 */
export type RouteSource = 'classifier' | 'command' | 'fallback'

/** 一次路由判定结果 */
export interface RouteDecision {
  /** 命中的车道 */
  route: Route
  /** 置信度 0~1（命令/兜底恒为 1） */
  confidence: number
  /** 判定理由（供日志与 UI 说明） */
  reason: string
  /** 决策来源 */
  source: RouteSource
}

/** 低于此置信度时降级到 chat */
export const CONFIDENCE_THRESHOLD = 0.6

/** 车道展示名（UI 徽标用；chat 不展示徽标） */
export const ROUTE_LABELS: Record<Route, string> = {
  chat: '对话',
  knowledge: '知识库',
  web: '联网',
  agent: '任务'
}
