/**
 * 策略编辑草稿：构造空草稿 / 从现有策略克隆 / 草稿转创建入参。
 *
 * 编辑器内部持有一个可变的完整 SecurityPolicyRule 草稿（含 id 等，仅用于编辑态回填），
 * 保存时按新建/编辑分别转成 CreatePolicyInput 或 update patch。
 */
import type {
  SecurityPolicyRule,
  SecurityPolicyScope,
  SecurityPolicyApproval,
  SecurityPolicyCategory
} from '../../../../core/types'

/** 空适用范围 */
export function emptyScope(): SecurityPolicyScope {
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

/** 默认审批配置（不需审批） */
export function defaultApproval(): SecurityPolicyApproval {
  return { required: false, approverRoleIds: [], approverUserIds: [] }
}

/** 编辑草稿类型（= 完整策略，新建时 id 为空串占位） */
export type PolicyDraft = SecurityPolicyRule

/**
 * 构造新建草稿。
 * @param category 预选分类（取当前列表所在分类）
 */
export function blankDraft(category: SecurityPolicyCategory): PolicyDraft {
  const now = new Date().toISOString()
  return {
    id: '',
    name: '',
    code: '',
    description: '',
    category,
    type: '访问控制',
    status: 'disabled',
    enabled: false,
    riskLevel: 'L2',
    priority: 1,
    scope: emptyScope(),
    conditions: [],
    action: 'allow',
    defaultAction: 'deny',
    rejectionMessage: '',
    approval: defaultApproval(),
    version: 'v1',
    runtimeEnforced: false,
    createdAt: now,
    updatedAt: now
  }
}

/** 深拷贝一条现有策略为草稿（编辑态） */
export function cloneDraft(policy: SecurityPolicyRule): PolicyDraft {
  return JSON.parse(JSON.stringify(policy)) as PolicyDraft
}
