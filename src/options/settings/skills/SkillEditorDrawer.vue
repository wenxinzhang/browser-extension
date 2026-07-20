<!--
  新建/编辑 Skill 抽屉（完整表单，右侧抽屉）
  新建：id 为空；编辑：传入 skill。保存经 useSkillsAdmin.create/update（唯一性与必填由服务层+此处双重校验）。
-->
<template>
  <SkillModal :title="isEdit ? '编辑 Skill' : '新建 Skill'" drawer @close="emit('close')">
    <form class="form" @submit.prevent>
      <!-- 分组一：基本信息 -->
      <section class="group">
        <h4 class="group-title">基本信息</h4>
        <div class="grid">
          <label class="field icon-field">
            <span class="label">图标</span>
            <input v-model="draft.icon" class="input icon" maxlength="2" placeholder="⚡" />
          </label>
          <label class="field grow">
            <span class="label">名称 *</span>
            <input v-model="draft.name" class="input" placeholder="技能名称" />
          </label>
        </div>

        <label class="field">
          <span class="label">技能标识 code *</span>
          <input v-model="draft.code" class="input mono" placeholder="如 backend-codegen" />
        </label>

        <label class="field">
          <span class="label">描述</span>
          <textarea v-model="draft.description" rows="3" class="input" placeholder="这个技能做什么"></textarea>
        </label>
      </section>

      <!-- 分组（仅剧本技能）：剧本内容，即命中相似任务时注入 Planner 的「已验证经验」正文 -->
      <section v-if="hasPlaybook" class="group">
        <h4 class="group-title">剧本内容</h4>
        <p class="group-hint">命中相似任务时，以下意图与步骤会作为「已验证经验」注入规划，减少试错。</p>

        <label class="field">
          <span class="label">意图</span>
          <input v-model="playbookIntent" class="input" placeholder="这个剧本解决什么任务" />
        </label>

        <label class="field">
          <span class="label">计划步骤（每行一步）</span>
          <textarea v-model="planStepsText" rows="5" class="input" placeholder="打开首页&#10;输入关键词&#10;提交搜索"></textarea>
        </label>

        <label class="field">
          <span class="label">动作要点（每行一条，可选）</span>
          <textarea v-model="actionHintsText" rows="3" class="input" placeholder="搜索优先 input_text(submit:true)"></textarea>
        </label>
      </section>

      <!-- 分组二：分类与风险 -->
      <section class="group">
        <h4 class="group-title">分类与风险</h4>
        <div class="grid">
          <label class="field grow">
            <span class="label">分类</span>
            <select v-model="draft.category" class="input">
              <option v-for="(l, k) in CATEGORY_LABEL" :key="k" :value="k">{{ l }}</option>
            </select>
          </label>
          <label class="field grow">
            <span class="label">风险等级</span>
            <select v-model="draft.riskLevel" class="input">
              <option v-for="r in RISKS" :key="r" :value="r">{{ r }}</option>
            </select>
          </label>
        </div>

        <div class="grid">
          <label class="field grow">
            <span class="label">版本</span>
            <input v-model="draft.version" class="input" placeholder="v1.0.0" />
          </label>
          <label class="field grow">
            <span class="label">超时（秒）</span>
            <input v-model.number="draft.timeout" type="number" min="1" class="input" />
          </label>
        </div>
      </section>

      <!-- 分组三：CLI 与触发 -->
      <section class="group">
        <h4 class="group-title">CLI 与触发</h4>
        <label class="field">
          <span class="label">CLI 命令（可选，前端不执行）</span>
          <input v-model="draft.command" class="input mono" placeholder="如 npm run generate" />
          <span v-if="danger.length" class="danger-hint">⚠ 命中高危特征，将标记为高风险并默认停用</span>
        </label>

        <label class="field">
          <span class="label">触发关键词（逗号分隔）</span>
          <input v-model="keywordsText" class="input" placeholder="生成后端, 创建模块" />
        </label>
      </section>

      <!-- 分组四：适用与启用 -->
      <section class="group">
        <h4 class="group-title">适用与启用</h4>
        <div class="field">
          <span class="label">适用智能体</span>
          <div class="checks">
            <label v-for="a in AGENTS" :key="a.id" class="check">
              <input type="checkbox" :value="a.id" :checked="draft.applicableAgentIds.includes(a.id)" @change="toggleAgent(a.id)" />
              {{ a.label }}
            </label>
          </div>
        </div>

        <label class="check enable-row">
          <input v-model="draft.enabled" type="checkbox" :disabled="highRisk" />
          启用该技能<span v-if="highRisk" class="muted">（高风险技能需手动在列表启用）</span>
        </label>
      </section>

      <p v-if="formError" class="error">{{ formError }}</p>
    </form>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">取消</button>
      <button class="btn-primary" type="button" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </template>
  </SkillModal>
</template>

<script setup lang="ts">
  import { ref, reactive, computed, watch } from 'vue'
  import type { SkillConfig, SkillCategory, SkillRiskLevel } from '../../../core/types'
  import { scanDangerousCommand } from '../../../core/skills/skillService'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import { CATEGORY_LABEL } from './skillMeta'
  import SkillModal from './SkillModal.vue'

  const props = defineProps<{ skill: SkillConfig | null }>()
  const emit = defineEmits<{ close: []; saved: [name: string] }>()

  const { create, update, error } = useSkillsAdmin()

  const RISKS: SkillRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']
  const AGENTS = [
    { id: 'planner', label: '规划' },
    { id: 'navigator', label: '执行' },
    { id: 'validator', label: '校验' }
  ]

  const isEdit = computed(() => !!props.skill)

  /** 表单草稿（仅承载可编辑字段） */
  const draft = reactive({
    icon: '⚡',
    name: '',
    code: '',
    description: '',
    category: 'query' as SkillCategory,
    riskLevel: 'L0' as SkillRiskLevel,
    version: 'v1.0.0',
    timeout: 60,
    command: '',
    applicableAgentIds: [] as string[],
    enabled: true
  })
  const keywordsText = ref('')
  const saving = ref(false)
  const formError = ref<string | null>(null)

  // —— 剧本正文（仅剧本技能可编辑；步骤/要点以「每行一条」文本编辑，保存时拆回数组）——
  const hasPlaybook = computed(() => !!props.skill?.playbook)
  const playbookIntent = ref('')
  const planStepsText = ref('')
  const actionHintsText = ref('')

  /** 用传入技能初始化草稿 */
  watch(
    () => props.skill,
    (s) => {
      if (!s) return
      Object.assign(draft, {
        icon: s.icon,
        name: s.name,
        code: s.code,
        description: s.description,
        category: s.category,
        riskLevel: s.riskLevel,
        version: s.version,
        timeout: s.timeout,
        command: s.command ?? '',
        applicableAgentIds: [...s.applicableAgentIds],
        enabled: s.enabled
      })
      keywordsText.value = s.triggerRules.keywords.join(', ')
      // 剧本正文：每行一条，便于文本编辑
      playbookIntent.value = s.playbook?.intent ?? ''
      planStepsText.value = (s.playbook?.planSteps ?? []).join('\n')
      actionHintsText.value = (s.playbook?.actionHints ?? []).join('\n')
    },
    { immediate: true }
  )

  /** 把「每行一条」文本拆为去空数组 */
  function linesToArray(text: string): string[] {
    return text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
  }

  const danger = computed(() => scanDangerousCommand(draft.command))
  const highRisk = computed(() => ['L3', 'L4', 'L5'].includes(draft.riskLevel) || danger.value.length > 0)

  // 高风险时强制不自动启用
  watch(highRisk, (v) => {
    if (v) draft.enabled = false
  })

  /** 勾选/取消适用智能体 */
  function toggleAgent(id: string): void {
    const i = draft.applicableAgentIds.indexOf(id)
    if (i === -1) draft.applicableAgentIds.push(id)
    else draft.applicableAgentIds.splice(i, 1)
  }

  /** 组装提交 patch */
  function buildPatch(): Partial<SkillConfig> {
    const keywords = keywordsText.value
      .split(/[,，]/)
      .map((k) => k.trim())
      .filter(Boolean)
    // 仅剧本技能回写 playbook：保留 hitTotal/hitSuccess/lastHitAt 等命中统计（编辑正文不应清零）
    const playbook: Partial<SkillConfig> = props.skill?.playbook
      ? {
          playbook: {
            ...props.skill.playbook,
            intent: playbookIntent.value.trim(),
            planSteps: linesToArray(planStepsText.value),
            actionHints: linesToArray(actionHintsText.value)
          }
        }
      : {}
    return {
      ...playbook,
      icon: draft.icon || '⚡',
      name: draft.name.trim(),
      code: draft.code.trim(),
      description: draft.description.trim(),
      category: draft.category,
      riskLevel: draft.riskLevel,
      version: draft.version.trim() || 'v1.0.0',
      timeout: draft.timeout,
      command: draft.command.trim() || undefined,
      applicableAgentIds: draft.applicableAgentIds,
      enabled: highRisk.value ? false : draft.enabled,
      triggerRules: {
        keywords,
        excludedKeywords: props.skill?.triggerRules.excludedKeywords ?? [],
        regexPatterns: props.skill?.triggerRules.regexPatterns ?? [],
        intentType: props.skill?.triggerRules.intentType,
        priority: props.skill?.triggerRules.priority ?? 1,
        autoTrigger: props.skill?.triggerRules.autoTrigger ?? false,
        requireConfirmation: highRisk.value ? true : (props.skill?.triggerRules.requireConfirmation ?? true),
        confidenceThreshold: props.skill?.triggerRules.confidenceThreshold
      }
    }
  }

  /** 保存（新建或更新） */
  async function save(): Promise<void> {
    formError.value = null
    if (!draft.name.trim()) {
      formError.value = '技能名称不能为空'
      return
    }
    if (!draft.code.trim()) {
      formError.value = '技能标识 code 不能为空'
      return
    }
    saving.value = true
    error.value = null
    try {
      const patch = buildPatch()
      if (isEdit.value && props.skill) {
        await update(props.skill.id, patch)
      } else {
        await create(patch)
      }
      // 服务层错误经 useSkillsAdmin.error 暴露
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
    gap: 20px;
  }

  /* 分组：卡片式区块，标题 + 内部字段纵向铺开，视觉上把长表单切成几段 */
  .group {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .group-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .group-hint {
    margin: -4px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-secondary);
  }

  .grid {
    display: flex;
    gap: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field.grow {
    flex: 1;
    min-width: 0;
  }

  .icon-field {
    flex: 0 0 auto;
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

  .input.icon {
    width: 56px;
    text-align: center;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .danger-hint {
    font-size: 12px;
    color: var(--set-danger);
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
