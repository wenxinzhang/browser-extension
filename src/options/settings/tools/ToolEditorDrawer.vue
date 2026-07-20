<!--
  新建/编辑工具抽屉（完整表单，右侧抽屉）
  新建：tool 为 null；编辑：传入 tool。保存经 useToolsAdmin.create/update（唯一性与必填由服务层+此处双重校验）。
  内置工具：name/code/description/protocol/command 只读，仅可改分类/风险/权限/运行限制/启停。
-->
<template>
  <ToolModal drawer :title="isEdit ? '编辑工具' : '新建工具'" @close="emit('close')">
    <form class="form" @submit.prevent>
      <div class="grid">
        <label class="field">
          <span class="label">图标</span>
          <input v-model="draft.icon" class="input icon" maxlength="2" placeholder="🔧" />
        </label>
        <label class="field grow">
          <span class="label">名称 *</span>
          <input v-model="draft.name" class="input" :disabled="lockCore" placeholder="工具名称" />
        </label>
      </div>

      <label class="field">
        <span class="label">工具标识 code *</span>
        <input v-model="draft.code" class="input mono" :disabled="lockCore" placeholder="如 read_file" />
      </label>

      <label class="field">
        <span class="label">描述</span>
        <textarea v-model="draft.description" rows="2" class="input" :disabled="lockCore" placeholder="这个工具做什么"></textarea>
      </label>

      <div class="grid">
        <label class="field">
          <span class="label">分类</span>
          <select v-model="draft.category" class="input">
            <option v-for="c in CATEGORY_ORDER" :key="c" :value="c">{{ categoryLabel(c) }}</option>
          </select>
        </label>
        <label class="field">
          <span class="label">风险等级</span>
          <select v-model="draft.riskLevel" class="input">
            <option v-for="r in RISK_ORDER" :key="r" :value="r">{{ r }}</option>
          </select>
        </label>
      </div>

      <div class="grid">
        <label class="field">
          <span class="label">版本</span>
          <input v-model="draft.version" class="input" placeholder="v1.0.0" />
        </label>
        <label class="field">
          <span class="label">协议</span>
          <select v-model="draft.protocol" class="input" :disabled="lockCore">
            <option v-for="p in PROTOCOLS" :key="p" :value="p">{{ p }}</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span class="label">命令 / 执行入口（前端不执行）</span>
        <input v-model="draft.command" class="input mono" :disabled="lockCore" placeholder="如 npm run build" />
      </label>

      <div class="grid">
        <label class="field">
          <span class="label">超时（秒）</span>
          <input v-model.number="draft.timeout" type="number" min="1" class="input" />
        </label>
        <label class="field">
          <span class="label">重试次数</span>
          <input v-model.number="draft.retryCount" type="number" min="0" class="input" />
        </label>
        <label class="field">
          <span class="label">并发上限</span>
          <input v-model.number="draft.maxConcurrency" type="number" min="1" class="input" />
        </label>
      </div>

      <div class="field">
        <span class="label">权限开关</span>
        <div class="checks">
          <label class="check">
            <input v-model="draft.requireApproval" type="checkbox" />
            需要审批
          </label>
          <label class="check">
            <input v-model="draft.requireConfirmation" type="checkbox" />
            需要二次确认
          </label>
          <label class="check">
            <input v-model="draft.allowAutoExecute" type="checkbox" :disabled="highRisk" />
            允许自动执行
          </label>
        </div>
      </div>

      <label class="check enable-row">
        <input v-model="draft.enabled" type="checkbox" :disabled="highRisk" />
        启用该工具<span v-if="highRisk" class="muted">（高风险工具需手动在列表启用）</span>
      </label>

      <p v-if="formError" class="error">{{ formError }}</p>
    </form>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">取消</button>
      <button class="btn-primary" type="button" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </template>
  </ToolModal>
</template>

<script setup lang="ts">
  import { ref, reactive, computed, watch } from 'vue'
  import type {
    ToolConfig,
    ToolCategory,
    ToolRiskLevel,
    ToolProtocol
  } from '../../../core/types'
  import { useToolsAdmin } from './useToolsAdmin'
  import { CATEGORY_ORDER, RISK_ORDER, categoryLabel } from './toolMeta'
  import ToolModal from './ToolModal.vue'

  const props = defineProps<{ tool: ToolConfig | null }>()
  const emit = defineEmits<{ close: []; saved: [name: string] }>()

  const { create, update, error } = useToolsAdmin()

  const PROTOCOLS: ToolProtocol[] = ['cli', 'http', 'mcp', 'internal']

  const isEdit = computed(() => props.tool !== null)
  // 内置工具的核心字段只读
  const lockCore = computed(() => !!props.tool?.builtin)

  /** 表单草稿（仅承载可编辑字段） */
  const draft = reactive({
    icon: '🔧',
    name: '',
    code: '',
    description: '',
    category: 'cli' as ToolCategory,
    riskLevel: 'L0' as ToolRiskLevel,
    version: 'v1.0.0',
    protocol: 'cli' as ToolProtocol,
    command: '',
    timeout: 60,
    retryCount: 0,
    maxConcurrency: 1,
    enabled: true,
    requireApproval: false,
    requireConfirmation: true,
    allowAutoExecute: false
  })
  const saving = ref(false)
  const formError = ref<string | null>(null)

  /** 用传入工具初始化草稿（编辑拷贝含权限/运行限制；新建用默认值） */
  watch(
    () => props.tool,
    (t) => {
      if (!t) return
      Object.assign(draft, {
        icon: t.icon ?? '🔧',
        name: t.name,
        code: t.code,
        description: t.description,
        category: t.category,
        riskLevel: t.riskLevel,
        version: t.version,
        protocol: t.protocol ?? 'cli',
        command: t.command ?? '',
        timeout: t.runtime.timeout,
        retryCount: t.runtime.retryCount,
        maxConcurrency: t.runtime.maxConcurrency,
        enabled: t.enabled,
        requireApproval: t.permissions.requireApproval,
        requireConfirmation: t.permissions.requireConfirmation,
        allowAutoExecute: t.permissions.allowAutoExecute
      })
    },
    { immediate: true }
  )

  const highRisk = computed(() => ['L3', 'L4', 'L5'].includes(draft.riskLevel))

  // 高风险时强制不自动启用、禁止自动执行
  watch(highRisk, (v) => {
    if (v) {
      draft.enabled = false
      draft.allowAutoExecute = false
    }
  })

  /** 组装提交 patch（合并权限对象与运行限制对象） */
  function buildPatch(): Partial<ToolConfig> {
    const basePerms = props.tool?.permissions
    const baseRuntime = props.tool?.runtime
    return {
      icon: draft.icon || '🔧',
      name: draft.name.trim(),
      code: draft.code.trim(),
      description: draft.description.trim(),
      category: draft.category,
      riskLevel: draft.riskLevel,
      version: draft.version.trim() || 'v1.0.0',
      protocol: draft.protocol,
      command: draft.command.trim() || undefined,
      enabled: highRisk.value ? false : draft.enabled,
      permissions: {
        allowedAgentIds: basePerms?.allowedAgentIds ?? [],
        allowedSkillIds: basePerms?.allowedSkillIds ?? [],
        allowedRoleIds: basePerms?.allowedRoleIds ?? [],
        allowedDirectories: basePerms?.allowedDirectories ?? [],
        allowedDatabaseIds: basePerms?.allowedDatabaseIds ?? [],
        allowedDomains: basePerms?.allowedDomains ?? [],
        allowedApiIds: basePerms?.allowedApiIds ?? [],
        allowedMcpServerIds: basePerms?.allowedMcpServerIds ?? [],
        requireApproval: draft.requireApproval,
        requireConfirmation: draft.requireConfirmation,
        allowAutoExecute: highRisk.value ? false : draft.allowAutoExecute
      },
      runtime: {
        timeout: draft.timeout,
        retryCount: draft.retryCount,
        maxConcurrency: draft.maxConcurrency,
        rateLimitPerMinute: baseRuntime?.rateLimitPerMinute,
        dailyLimit: baseRuntime?.dailyLimit,
        maxInputSize: baseRuntime?.maxInputSize,
        maxOutputSize: baseRuntime?.maxOutputSize
      }
    }
  }

  /** 保存（新建或更新） */
  async function save(): Promise<void> {
    formError.value = null
    if (!draft.name.trim()) {
      formError.value = '工具名称不能为空'
      return
    }
    if (!draft.code.trim()) {
      formError.value = '工具标识 code 不能为空'
      return
    }
    saving.value = true
    error.value = null
    try {
      const patch = buildPatch()
      if (isEdit.value && props.tool) {
        await update(props.tool.id, patch)
      } else {
        await create(patch)
      }
      // 服务层错误经 useToolsAdmin.error 暴露
      if (error.value) {
        formError.value = error.value
        return
      }
      emit('saved', draft.name.trim())
    } finally {
      saving.value = false
    }
  }
</script>

<style scoped>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .grid {
    display: flex;
    gap: 12px;
  }

  .field {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
  }

  .field.grow {
    flex: 1;
  }

  .label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .input {
    height: 36px;
    padding: 0 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  textarea.input {
    height: auto;
    padding: 8px 10px;
    line-height: 1.5;
    resize: vertical;
  }

  .input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .input:disabled {
    color: var(--set-text-placeholder);
    background: var(--set-page-bg);
    cursor: not-allowed;
  }

  .input.icon {
    width: 56px;
    flex: none;
    text-align: center;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .checks {
    display: flex;
    gap: 16px;
  }

  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
  }

  .enable-row {
    padding-top: 4px;
  }

  .muted {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .error {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fdeeee;
    border-radius: 8px;
  }

  .btn-ghost,
  .btn-primary {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:disabled {
    cursor: not-allowed;
    background: var(--set-text-placeholder);
  }
</style>
