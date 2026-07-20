<!--
  编辑器·规则条件页签
  结构化条件行（逻辑连接 + 字段 + 运算符 + 值），非脚本。每行标注是否已接运行时强制。
  从第二行起显示逻辑连接符（AND/OR/NOT）。
-->
<template>
  <div class="cond">
    <p class="intro">
      条件为结构化配置（非脚本）。已接运行时的字段命中后由安全服务实际判定；仅配置字段先保存、运行时后续接入。
    </p>

    <div v-if="draft.conditions.length === 0" class="empty">
      <p>暂无条件，命中即按「执行动作」处理。点击下方添加条件。</p>
    </div>

    <div v-for="(c, i) in draft.conditions" :key="c.id" class="row">
      <select v-if="i > 0" v-model="c.logic" class="input logic" aria-label="逻辑连接">
        <option v-for="l in LOGIC_OPTIONS" :key="l.value" :value="l.value">{{ l.label }}</option>
      </select>
      <span v-else class="logic-first">当</span>

      <select :value="c.field" class="input field" aria-label="字段" @change="onFieldChange(c, $event)">
        <option v-for="f in CONDITION_FIELDS" :key="f.value" :value="f.value">{{ f.label }}</option>
      </select>

      <select v-model="c.operator" class="input op" aria-label="运算符">
        <option v-for="o in operatorsFor(c.field)" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>

      <select v-if="valueTypeOf(c.field) === 'risk'" v-model="c.value" class="input val" aria-label="值">
        <option v-for="r in RISK_LEVELS" :key="r" :value="r">{{ r }}</option>
      </select>
      <input
        v-else
        class="input val"
        :type="valueTypeOf(c.field) === 'number' ? 'number' : 'text'"
        :value="c.value ?? ''"
        :placeholder="placeholderFor(c.field)"
        aria-label="值"
        @input="onValueInput(c, $event)"
      />

      <span v-if="!isEnforced(c.field)" class="badge warn" title="该字段运行时暂不强制">仅配置</span>
      <span v-else class="badge ok" title="该字段已接入运行时强制">已接</span>

      <button class="del" type="button" aria-label="删除条件" @click="removeAt(i)">
        <CloseIcon :size="14" />
      </button>
    </div>

    <button class="add-btn" type="button" @click="addCondition">
      <PlusIcon :size="15" />
      添加条件
    </button>
  </div>
</template>

<script setup lang="ts">
  import type { SecurityPolicyRule, SecurityPolicyCondition, SecurityRiskLevel } from '../../../../core/types'
  import { newId } from '../../../../core/util/id'
  import { CloseIcon, PlusIcon } from '../../../../sidepanel/ui/icons'
  import {
    CONDITION_FIELDS,
    OPERATORS_BY_TYPE,
    LOGIC_OPTIONS,
    fieldOf,
    type ConditionField
  } from './conditionMeta'

  const props = defineProps<{ draft: SecurityPolicyRule }>()

  const RISK_LEVELS: SecurityRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

  /** 字段值类型 */
  function valueTypeOf(field: string): ConditionField['valueType'] {
    return fieldOf(field)?.valueType ?? 'text'
  }

  /** 字段是否已接运行时 */
  function isEnforced(field: string): boolean {
    return !!fieldOf(field)?.runtimeEnforced
  }

  /** 该字段可用运算符 */
  function operatorsFor(field: string) {
    return OPERATORS_BY_TYPE[valueTypeOf(field)]
  }

  /** 值输入占位 */
  function placeholderFor(field: string): string {
    const t = valueTypeOf(field)
    if (t === 'time') return '如 09:00-18:00'
    if (t === 'number') return '如 100'
    return '输入值'
  }

  /** 添加一条条件（默认首个字段 + 其默认运算符 + 空值） */
  function addCondition(): void {
    const field = CONDITION_FIELDS[0]
    const cond: SecurityPolicyCondition = {
      id: newId(),
      field: field.value,
      operator: OPERATORS_BY_TYPE[field.valueType][0].value,
      value: field.valueType === 'risk' ? 'L3' : '',
      logic: props.draft.conditions.length > 0 ? 'AND' : undefined,
      runtimeEnforced: field.runtimeEnforced
    }
    props.draft.conditions.push(cond)
  }

  /** 某值类型的初始空值（risk 给默认等级，number 给 0，其余空串） */
  function initialValue(t: ConditionField['valueType']): unknown {
    if (t === 'risk') return 'L3'
    if (t === 'number') return 0
    return ''
  }

  /**
   * 字段变更时：重置运算符为该类型首个、同步 runtimeEnforced 标记。
   * 当值类型发生变化时清空旧值为该类型初始值，避免残留跨类型语义错位值
   * （如从"调用次数"数字切到"请求时间"仍留着数字字符串）。
   */
  function onFieldChange(c: SecurityPolicyCondition, e: Event): void {
    const prevField = c.field
    c.field = (e.target as HTMLSelectElement).value
    const t = valueTypeOf(c.field)
    c.operator = OPERATORS_BY_TYPE[t][0].value
    c.runtimeEnforced = isEnforced(c.field)
    if (valueTypeOf(prevField) !== t) c.value = initialValue(t)
  }

  /** 值输入：number 类型 coerce 成数字存储（避免字典序比较），其余存字符串 */
  function onValueInput(c: SecurityPolicyCondition, e: Event): void {
    const raw = (e.target as HTMLInputElement).value
    c.value = valueTypeOf(c.field) === 'number' ? (raw === '' ? '' : Number(raw)) : raw
  }

  /** 删除第 i 条；若删除的是第一条，把新首条的 logic 清掉 */
  function removeAt(i: number): void {
    props.draft.conditions.splice(i, 1)
    if (props.draft.conditions.length > 0) props.draft.conditions[0].logic = undefined
  }
</script>

<style scoped>
  .cond {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .intro {
    padding: 10px 12px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 8px;
  }

  .empty {
    padding: 24px 8px;
    font-size: 13px;
    color: var(--set-text-placeholder);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .input {
    height: 34px;
    padding: 0 8px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .logic {
    width: 92px;
  }

  .logic-first {
    width: 92px;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }

  .field {
    flex: 1;
    min-width: 130px;
  }

  .op {
    width: 120px;
  }

  .val {
    flex: 1;
    min-width: 100px;
  }

  .badge {
    padding: 1px 8px;
    font-size: 11px;
    border-radius: 10px;
  }

  .badge.ok {
    color: #16a34a;
    background: rgba(22, 163, 74, 0.12);
  }

  .badge.warn {
    color: #d97706;
    background: rgba(217, 119, 6, 0.12);
  }

  .del {
    display: inline-flex;
    padding: 6px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: 1px solid var(--set-border-strong);
    border-radius: 6px;
  }

  .del:hover {
    color: var(--set-danger);
    border-color: var(--set-danger);
  }

  .add-btn {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    align-self: flex-start;
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
    color: var(--set-primary);
    cursor: pointer;
    background: var(--set-primary-light);
    border: 1px dashed var(--set-primary);
    border-radius: 8px;
  }
</style>
