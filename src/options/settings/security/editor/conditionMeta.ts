/**
 * 规则条件字段 / 运算符元数据（结构化，非脚本；禁止 eval）
 *
 * 字段分两类：已接运行时强制（工具风险/命令/目录/域名，运行时由 securityService 判定）
 * 与仅配置（其余，运行时暂不强制，UI 标注）。运算符按字段类型给出可选集合。
 */

/** 条件字段定义 */
export interface ConditionField {
  value: string
  label: string
  /** 值类型：决定输入控件与可用运算符 */
  valueType: 'risk' | 'text' | 'number' | 'time'
  /** 是否已接运行时强制 */
  runtimeEnforced: boolean
}

/** 可选条件字段 */
export const CONDITION_FIELDS: ConditionField[] = [
  { value: 'tool.riskLevel', label: '工具风险等级', valueType: 'risk', runtimeEnforced: true },
  { value: 'tool.command', label: '执行命令', valueType: 'text', runtimeEnforced: true },
  { value: 'resource.directory', label: '目标目录', valueType: 'text', runtimeEnforced: true },
  { value: 'resource.domain', label: '目标域名', valueType: 'text', runtimeEnforced: true },
  { value: 'request.time', label: '请求时间', valueType: 'time', runtimeEnforced: false },
  { value: 'request.count', label: '调用次数', valueType: 'number', runtimeEnforced: false },
  { value: 'user.role', label: '用户角色', valueType: 'text', runtimeEnforced: false },
  { value: 'data.classification', label: '数据密级', valueType: 'text', runtimeEnforced: false }
]

/** 运算符定义 */
export interface ConditionOperator {
  value: string
  label: string
}

/** 按值类型给出可用运算符 */
export const OPERATORS_BY_TYPE: Record<ConditionField['valueType'], ConditionOperator[]> = {
  risk: [
    { value: 'gte', label: '≥' },
    { value: 'lte', label: '≤' },
    { value: 'eq', label: '=' },
    { value: 'gt', label: '>' },
    { value: 'lt', label: '<' }
  ],
  text: [
    { value: 'eq', label: '等于' },
    { value: 'ne', label: '不等于' },
    { value: 'contains', label: '包含' },
    { value: 'matches', label: '匹配（子串）' },
    { value: 'in', label: '属于（逗号分隔）' }
  ],
  number: [
    { value: 'gte', label: '≥' },
    { value: 'lte', label: '≤' },
    { value: 'eq', label: '=' },
    { value: 'gt', label: '>' },
    { value: 'lt', label: '<' }
  ],
  time: [
    { value: 'between', label: '介于（HH:mm-HH:mm）' },
    { value: 'before', label: '早于（HH:mm）' },
    { value: 'after', label: '晚于（HH:mm）' }
  ]
}

/** 逻辑连接符 */
export const LOGIC_OPTIONS: { value: 'AND' | 'OR' | 'NOT'; label: string }[] = [
  { value: 'AND', label: '且 AND' },
  { value: 'OR', label: '或 OR' },
  { value: 'NOT', label: '非 NOT' }
]

/** 按字段 value 查其定义 */
export function fieldOf(value: string): ConditionField | undefined {
  return CONDITION_FIELDS.find((f) => f.value === value)
}
