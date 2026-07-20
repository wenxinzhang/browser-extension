/**
 * 技能种子数据（演示用）
 *
 * 首次运行且无自定义技能时注入，让管理台像参考图一样有真实可编辑数据。
 * 这些是落库的真实 SkillConfig（可在页面内编辑/删除），统计与分类数量据此动态算出，
 * 不在渲染逻辑里写死任何数字。正式技能由用户或后续接口写入。
 */
import type {
  SkillConfig,
  SkillCategory,
  SkillRiskLevel,
  SkillCapability,
  SkillContext,
  SkillRunLog
} from '../types'

/** 构造种子技能的输入（仅需关心差异字段，其余走默认） */
interface SeedInput {
  code: string
  name: string
  icon: string
  category: SkillCategory
  riskLevel: SkillRiskLevel
  version: string
  enabled: boolean
  /** 距今多少分钟前运行过（用于最近运行/近 7 日统计的相对基准） */
  lastRunMinutesAgo: number
  description: string
  capabilities: SkillCapability[]
  command?: string
  keywords: string[]
  invocation7d: number
  failure7d: number
}

const HOUR = 60
const DAY = 24 * HOUR

/**
 * 由精简输入构造完整 SkillConfig 种子
 * @param s 差异字段
 * @param now 基准时间戳（毫秒），用于派生 lastRunAt/创建时间
 */
function makeSeed(s: SeedInput, now: number): SkillConfig {
  const lastRun = now - s.lastRunMinutesAgo * 60 * 1000
  const iso = new Date(lastRun).toISOString()
  const context: SkillContext = 'none'
  const successes = Math.max(0, s.invocation7d - s.failure7d)
  return {
    id: `seed-${s.code}`,
    name: s.name,
    icon: s.icon,
    promptTemplate: '',
    context,
    builtin: false,
    code: s.code,
    description: s.description,
    category: s.category,
    status: s.enabled ? 'enabled' : 'disabled',
    enabled: s.enabled,
    riskLevel: s.riskLevel,
    version: s.version,
    capabilities: s.capabilities,
    command: s.command,
    workDirectory: s.command ? '{{projectRoot}}' : undefined,
    triggerRules: {
      keywords: s.keywords,
      excludedKeywords: [],
      regexPatterns: [],
      priority: 1,
      autoTrigger: s.riskLevel === 'L0' || s.riskLevel === 'L1',
      requireConfirmation: s.riskLevel !== 'L0' && s.riskLevel !== 'L1'
    },
    permissions: {
      requiredToolIds: s.capabilities.map((c) => c.id),
      requiredMcpServerIds: [],
      allowedApiIds: [],
      allowedDomains: [],
      allowedDirectories: s.command ? ['{{projectRoot}}/src'] : [],
      allowedRoles: ['planner', 'navigator'],
      requireApproval: s.riskLevel === 'L3' || s.riskLevel === 'L4' || s.riskLevel === 'L5',
      allowAutoExecute: s.riskLevel === 'L0' || s.riskLevel === 'L1'
    },
    applicableAgentIds: ['planner', 'navigator'],
    timeout: 60,
    retryCount: s.riskLevel === 'L1' ? 1 : 0,
    versions: [{ version: s.version, note: '演示种子版本', updatedAt: iso, updatedBy: 'admin' }],
    lastRunAt: iso,
    invocationCount7d: s.invocation7d,
    successCount7d: successes,
    failureCount7d: s.failure7d,
    createdBy: 'admin',
    createdAt: iso,
    updatedBy: 'admin',
    updatedAt: iso
  }
}

/** 各技能的能力绑定定义 */
const CAP = {
  cli: { id: 'cli', name: 'CLI', type: 'cli' as const },
  prisma: { id: 'prisma', name: 'Prisma', type: 'cli' as const },
  file: { id: 'file', name: '文件写入', type: 'file' as const },
  dbRead: { id: 'db-read', name: '数据库只读', type: 'database' as const },
  browser: { id: 'browser', name: 'Browser', type: 'browser' as const },
  api: { id: 'api', name: 'API', type: 'api' as const },
  workflow: { id: 'workflow', name: '工作流', type: 'workflow' as const },
  mcp: { id: 'mcp', name: 'MCP', type: 'mcp' as const }
}

/** 种子输入表（覆盖 6 个分类、多种风险与状态；>10 条以触发分页） */
const SEED_INPUTS: SeedInput[] = [
  {
    code: 'backend-codegen', name: '后端代码生成', icon: '🧱', category: 'generation',
    riskLevel: 'L3', version: 'v1.2.0', enabled: true, lastRunMinutesAgo: 12,
    description: '基于数据库模型与模板，自动生成后端代码并写入项目文件。',
    capabilities: [CAP.cli, CAP.prisma, CAP.file], command: 'npm run generate:backend -- --module {{moduleName}}',
    keywords: ['生成后端', '创建模块', '添加 API', '生成控制器'], invocation7d: 42, failure7d: 2
  },
  {
    code: 'dept-data-query', name: '部门数据查询', icon: '🔎', category: 'query',
    riskLevel: 'L1', version: 'v1.0.3', enabled: true, lastRunMinutesAgo: 25,
    description: '按条件查询部门业务数据，只读访问数据库，不做任何写入。',
    capabilities: [CAP.dbRead], keywords: ['查询部门', '统计数据', '查数据'], invocation7d: 88, failure7d: 1
  },
  {
    code: 'page-automation', name: '页面自动操作', icon: '🖱️', category: 'operation',
    riskLevel: 'L3', version: 'v0.9.8', enabled: true, lastRunMinutesAgo: 1 * HOUR,
    description: '在当前网页上模拟点击、输入、跳转等操作，完成跨页任务。',
    capabilities: [CAP.browser], keywords: ['自动操作', '点击', '填表'], invocation7d: 31, failure7d: 3
  },
  {
    code: 'decision-engine', name: '决策建议引擎', icon: '🧭', category: 'decision',
    riskLevel: 'L2', version: 'v1.1.0', enabled: true, lastRunMinutesAgo: 2 * HOUR,
    description: '结合规则与模型分析，给出结构化决策建议。',
    capabilities: [CAP.mcp], keywords: ['决策', '建议', '分析'], invocation7d: 24, failure7d: 0
  },
  {
    code: 'report-generation', name: '数据汇总报告生成', icon: '📊', category: 'generation',
    riskLevel: 'L1', version: 'v1.0.5', enabled: true, lastRunMinutesAgo: 3 * HOUR,
    description: '汇总多源数据并按模板渲染为 Excel 报告。',
    capabilities: [CAP.file], keywords: ['生成报告', '汇总', '导出报表'], invocation7d: 19, failure7d: 0
  },
  {
    code: 'user-perm-batch', name: '用户权限批量更新', icon: '🔐', category: 'operation',
    riskLevel: 'L2', version: 'v1.0.2', enabled: false, lastRunMinutesAgo: 1 * DAY,
    description: '通过用户管理 API 批量调整用户权限，涉及写操作。',
    capabilities: [CAP.api], keywords: ['批量授权', '权限更新'], invocation7d: 6, failure7d: 1
  },
  {
    code: 'log-anomaly', name: '日志异常检测', icon: '🚨', category: 'decision',
    riskLevel: 'L1', version: 'v0.8.1', enabled: true, lastRunMinutesAgo: 1 * DAY,
    description: '分析运行日志，识别异常模式并触发告警。',
    capabilities: [CAP.dbRead], keywords: ['日志分析', '异常', '告警'], invocation7d: 15, failure7d: 2
  },
  {
    code: 'data-export', name: '数据导出', icon: '📤', category: 'operation',
    riskLevel: 'L1', version: 'v1.0.4', enabled: true, lastRunMinutesAgo: 1 * DAY,
    description: '把查询结果导出为 CSV/文件。',
    capabilities: [CAP.file], keywords: ['导出', 'CSV', '下载'], invocation7d: 27, failure7d: 0
  },
  {
    code: 'sql-explain', name: 'SQL 解释与优化', icon: '🗄️', category: 'query',
    riskLevel: 'L0', version: 'v1.0.0', enabled: true, lastRunMinutesAgo: 4 * HOUR,
    description: '解读 SQL 语句执行计划并给出优化建议（只读分析）。',
    capabilities: [CAP.dbRead], keywords: ['SQL', '优化', '解释语句'], invocation7d: 12, failure7d: 0
  },
  {
    code: 'git-commit', name: 'Git 提交助手', icon: '⌨️', category: 'cli',
    riskLevel: 'L2', version: 'v1.1.2', enabled: true, lastRunMinutesAgo: 5 * HOUR,
    description: '按变更内容生成规范化提交信息并执行提交。',
    capabilities: [CAP.cli], command: 'git commit -m "{{message}}"',
    keywords: ['提交', 'commit', 'git'], invocation7d: 33, failure7d: 1
  },
  {
    code: 'db-migrate', name: '数据库迁移执行', icon: '🧬', category: 'cli',
    riskLevel: 'L4', version: 'v0.7.0', enabled: false, lastRunMinutesAgo: 2 * DAY,
    description: '执行数据库结构迁移，高危写操作，默认停用，需人工审批。',
    capabilities: [CAP.cli, CAP.prisma], command: 'npx prisma migrate deploy',
    keywords: ['迁移', 'migrate', '建表'], invocation7d: 2, failure7d: 1
  },
  {
    code: 'release-flow', name: '发布流程编排', icon: '🚀', category: 'workflow',
    riskLevel: 'L2', version: 'v1.0.1', enabled: true, lastRunMinutesAgo: 6 * HOUR,
    description: '串联构建、测试、发布多个步骤的工作流编排。',
    capabilities: [CAP.workflow, CAP.cli], keywords: ['发布', '流程', '编排'], invocation7d: 9, failure7d: 0
  }
]

/**
 * 生成演示种子技能列表
 * @param now 基准时间戳（默认当前时间），便于测试注入固定时间
 */
export function buildSeedSkills(now: number = Date.now()): SkillConfig[] {
  return SEED_INPUTS.map((s) => makeSeed(s, now))
}

/**
 * 为种子技能生成若干示例运行日志，使「运行日志」页签非空。
 * 每个技能按其近 7 日调用数派生最多 6 条日志（含少量失败），时间自最近运行向前回溯。
 * @param skills 种子技能
 * @param now 基准时间戳
 */
export function buildSeedLogs(skills: SkillConfig[], now: number = Date.now()): SkillRunLog[] {
  const logs: SkillRunLog[] = []
  for (const s of skills) {
    const count = Math.min(6, s.invocationCount7d)
    const base = s.lastRunAt ? new Date(s.lastRunAt).getTime() : now
    let remainingFailures = s.failureCount7d
    for (let i = 0; i < count; i++) {
      const failed = remainingFailures > 0 && i < remainingFailures
      logs.push({
        id: `seedlog-${s.code}-${i}`,
        skillId: s.id,
        ranAt: base - i * 37 * 60 * 1000,
        agent: i % 2 === 0 ? 'planner' : 'navigator',
        trigger: i === 0 ? '手动测试' : '关键词触发',
        inputSummary: `示例输入 #${i + 1}`,
        result: failed ? '执行失败：示例错误（演示数据）' : '执行成功（演示数据）',
        status: failed ? 'failed' : 'success',
        durationMs: 150 + i * 60,
        operator: 'admin'
      })
    }
  }
  return logs
}

