/**
 * 种子安全策略：首次进入注入，映射项目现有真实约束（决策 C1）。
 *
 * 每条都对应真实基线或现有能力，非编造业务数据。内置策略 builtin=true 不可删。
 * "系统基线策略"是全局 SecurityPolicy 的列表化入口（详情读写现有全局策略）。
 */
import type { SecurityPolicyRule } from '../../../core/types'
import { newId } from '../../../core/util/id'

/** 生成一个空 scope */
function emptyScope(): SecurityPolicyRule['scope'] {
  return {
    userIds: [],
    roleIds: [],
    departmentIds: [],
    projectIds: [],
    agentIds: [],
    skillIds: [],
    toolIds: [],
    mcpServerIds: [],
    dataSourceIds: [],
    directories: [],
    domains: [],
    apiIds: []
  }
}

/** 生成一个不需审批的默认审批配置 */
function noApproval(): SecurityPolicyRule['approval'] {
  return { required: false, approverRoleIds: [], approverUserIds: [] }
}

/** 构造一条种子策略（补齐时间戳/版本等公共字段） */
function seed(
  partial: Omit<
    SecurityPolicyRule,
    'id' | 'version' | 'createdAt' | 'updatedAt' | 'scope' | 'approval' | 'conditions'
  > &
    Partial<Pick<SecurityPolicyRule, 'scope' | 'approval' | 'conditions'>>
): SecurityPolicyRule {
  const now = new Date().toISOString()
  return {
    id: newId(),
    version: 'v1',
    scope: emptyScope(),
    approval: noApproval(),
    conditions: [],
    createdAt: now,
    updatedAt: now,
    createdBy: 'system',
    ...partial
  }
}

/**
 * 构造全部种子策略。
 * @returns 内置策略数组（首条为系统基线策略）
 */
export function buildSeedPolicies(): SecurityPolicyRule[] {
  return [
    seed({
      name: '系统基线策略',
      code: 'baseline_global',
      description: '全局安全约束的单一事实源：风险分级门禁、命令黑名单、目录/域名白名单、危险动作确认与日志脱敏。工具权限不得突破本策略。',
      category: 'access_control',
      type: '系统基线',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L3',
      priority: 1,
      action: 'approve',
      defaultAction: 'deny',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '高风险工具需审批',
      code: 'tool_high_risk_approval',
      description: '风险等级超过免审批上限的工具调用需开启审批，未开启则禁止启用。',
      category: 'access_control',
      type: '工具权限',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L4',
      priority: 2,
      action: 'approve',
      defaultAction: 'deny',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '命令黑名单拦截',
      code: 'command_blocklist',
      description: '工具执行命令命中全局黑名单模式（如 rm -rf、drop table）时直接拒绝。',
      category: 'content_security',
      type: '操作控制',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L5',
      priority: 1,
      action: 'deny',
      defaultAction: 'deny',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '资源白名单约束',
      code: 'resource_whitelist',
      description: '文件目录与浏览器/API 域名不得超出全局白名单范围。',
      category: 'access_control',
      type: '访问控制',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L3',
      priority: 3,
      action: 'restrict_scope',
      defaultAction: 'deny',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '危险动作二次确认',
      code: 'confirm_dangerous',
      description: '执行高风险操作（提交/下单/删除）前需要用户二次确认。',
      category: 'session_security',
      type: '操作控制',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L3',
      priority: 1,
      action: 'confirm',
      defaultAction: 'confirm',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '日志敏感信息脱敏',
      code: 'log_secret_mask',
      description: '运行日志中的密钥、Token、密码等敏感信息自动脱敏后存储。',
      category: 'data_protection',
      type: '数据权限',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L2',
      priority: 1,
      action: 'mask',
      defaultAction: 'mask',
      builtin: true,
      runtimeEnforced: true
    }),
    seed({
      name: '安全策略变更审计',
      code: 'policy_change_audit',
      description: '所有安全策略的新建、修改、启停、删除均写入审计日志，普通用户不可删除审计记录。',
      category: 'behavior_audit',
      type: '行为审计',
      status: 'enabled',
      enabled: true,
      riskLevel: 'L2',
      priority: 1,
      action: 'allow_and_log',
      defaultAction: 'allow_and_log',
      builtin: true,
      runtimeEnforced: true
    })
  ]
}
