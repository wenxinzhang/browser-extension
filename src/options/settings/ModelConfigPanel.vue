<!--
  模型配置面板（中栏）
  编辑草稿的连接与参数：名称/标识/分组/API Key/API 地址/上下文长度/温度/Top P/启用。
  所有输入双向绑定到 useModelSettings 的 draft；逐字段校验错误就地展示。
-->
<template>
  <section v-if="draft" class="config-panel">
    <h2 class="panel-title">模型配置</h2>

    <!-- 模型标识：填好 Key + API 地址后点「拉取模型」，从账号可用模型里选；
         拉不到（端点不支持列表）时自动切到手动填写，二者共用一个控件、不占两行。
         用 div 而非 label：本字段首个可关联控件是「拉取模型」按钮，若用 label
         点击标题文字会误触发拉取（耗配额），故不走 label 隐式关联。 -->
    <div class="field">
      <span class="field-label-row">
        <span id="model-id-label" class="field-label">模型标识 <i class="req">*</i></span>
        <button class="fetch-btn" type="button" :disabled="fetchingModels" @click.prevent="onFetchModels">
          <RefreshIcon :size="13" :class="{ spin: fetchingModels }" />
          <span>{{ fetchingModels ? '拉取中…' : '拉取模型' }}</span>
        </button>
      </span>

      <!-- 有可用模型且非手动模式：下拉选择（选中即自动回填标识/上下文/多模态/分组） -->
      <select
        v-if="useSelect"
        class="field-input"
        :class="{ invalid: errors.modelId }"
        :value="draft.modelId"
        aria-labelledby="model-id-label"
        @change="onPickModel(val($event))"
      >
        <option value="" disabled>— 从 {{ modelOptions.length }} 个可用模型中选择 —</option>
        <option v-for="m in modelOptions" :key="m.id" :value="m.id">{{ m.text }}</option>
      </select>
      <!-- 无可用模型或手动模式：直接输入标识 -->
      <input
        v-else
        class="field-input"
        :class="{ invalid: errors.modelId }"
        :value="draft.modelId"
        aria-labelledby="model-id-label"
        placeholder="如 claude-3-5-sonnet-20240620"
        @input="set('modelId', val($event))"
      />

      <!-- 就近状态行：拉取进度/结果常驻显示，不像底部 toast 一闪而过 -->
      <span v-if="fetchState" class="fetch-state" :class="fetchState.kind">
        <span class="fetch-state-dot" aria-hidden="true" />
        <span class="fetch-state-text">{{ fetchState.text }}</span>
      </span>

      <!-- 手动 / 列表 切换：仅在已拉到模型时给入口，让用户能回到下拉或手填 -->
      <button v-if="hasRemote" class="mode-link" type="button" @click.prevent="manualMode = !manualMode">
        {{ manualMode ? '↩ 从拉取列表选择' : '手动填写标识' }}
      </button>

      <span v-if="errors.modelId" class="field-err">{{ errors.modelId }}</span>
    </div>

    <!-- 模型分组 -->
    <label class="field">
      <span class="field-label">模型分组</span>
      <select class="field-input" :value="draft.group" @change="set('group', val($event) as ModelGroup)">
        <option v-for="g in groupOptions" :key="g.value" :value="g.value">{{ g.label }}</option>
      </select>
    </label>

    <!-- API Key -->
    <label class="field">
      <span class="field-label">API Key <i v-if="isCloud" class="req">*</i></span>
      <div class="input-wrap">
        <input
          class="field-input"
          :class="{ invalid: errors.apiKey }"
          :type="showKey ? 'text' : 'password'"
          :value="draft.apiKey ?? ''"
          autocomplete="off"
          placeholder="仅保存在本地"
          @input="set('apiKey', val($event))"
        />
        <button class="eye-btn" type="button" :aria-label="showKey ? '隐藏密钥' : '显示密钥'" @click="showKey = !showKey">
          <component :is="showKey ? EyeOffIcon : EyeIcon" :size="16" />
        </button>
      </div>
      <span v-if="errors.apiKey" class="field-err">{{ errors.apiKey }}</span>
    </label>

    <!-- API 地址 -->
    <label class="field">
      <span class="field-label">API 地址 <i class="req">*</i></span>
      <input
        class="field-input"
        :class="{ invalid: errors.apiUrl }"
        :value="draft.apiUrl"
        :placeholder="urlHint"
        @input="set('apiUrl', val($event))"
      />
      <span class="field-hint">只填域名即可，如 {{ urlOriginHint }}，系统会自动补全 {{ urlSegHint }}；已带路径则保持不变。</span>
      <span v-if="errors.apiUrl" class="field-err">{{ errors.apiUrl }}</span>
    </label>

    <!-- 最大上下文长度 -->
    <label class="field">
      <span class="field-label">最大上下文长度</span>
      <div class="input-wrap">
        <input
          class="field-input"
          :class="{ invalid: errors.maxContextLength }"
          type="number"
          min="1"
          :value="draft.maxContextLength"
          @input="setNum('maxContextLength', $event)"
        />
        <span class="input-suffix">Token</span>
      </div>
      <span v-if="errors.maxContextLength" class="field-err">{{ errors.maxContextLength }}</span>
    </label>

    <!-- 默认温度 -->
    <div class="field">
      <span class="field-label">默认温度 (Temperature)</span>
      <div class="slider-row">
        <input
          class="field-input num-input"
          type="number"
          step="0.01"
          min="0"
          :max="tempMax"
          :value="draft.temperature"
          @input="setNum('temperature', $event)"
        />
        <div class="slider-wrap">
          <input class="slider" type="range" min="0" :max="tempMax" step="0.01" :value="draft.temperature" @input="setNum('temperature', $event)" />
          <div class="slider-scale"><span>0</span><span>{{ tempMax }}</span></div>
        </div>
      </div>
      <span v-if="errors.temperature" class="field-err">{{ errors.temperature }}</span>
    </div>

    <!-- 默认 Top P -->
    <div class="field">
      <span class="field-label">默认 Top P</span>
      <div class="slider-row">
        <input class="field-input num-input" type="number" step="0.01" min="0" max="1" :value="draft.topP" @input="setNum('topP', $event)" />
        <div class="slider-wrap">
          <input class="slider" type="range" min="0" max="1" step="0.01" :value="draft.topP" @input="setNum('topP', $event)" />
          <div class="slider-scale"><span>0</span><span>1</span></div>
        </div>
      </div>
      <span v-if="errors.topP" class="field-err">{{ errors.topP }}</span>
    </div>

    <!-- 是否启用 -->
    <div class="field-row">
      <span class="field-label">是否启用</span>
      <button class="toggle" :class="{ on: draft.enabled }" type="button" role="switch" :aria-checked="draft.enabled" @click="set('enabled', !draft.enabled)">
        <span class="toggle-knob" />
      </button>
      <span class="toggle-text">{{ draft.enabled ? '启用中' : '未启用' }}</span>
    </div>
  </section>

  <section v-else class="config-empty">在左侧选择或添加一个模型进行配置。</section>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import type { ModelConfig, ModelGroup, ModelProvider } from '../../core/types'
  import { useModelSettings, tempMaxOf } from '../../sidepanel/composables/useModelSettings'
  import { EyeIcon, EyeOffIcon, RefreshIcon } from '../../sidepanel/ui/icons'

  const { draft, errors, selectedId, updateDraft, remoteModels, fetchingModels, fetchModels, applyRemoteModel } = useModelSettings()

  const emit = defineEmits<{
    /** 拉取模型结果提示（交由父级 toast 展示；就近状态行是主反馈，此处为冗余保底） */
    (e: 'notify', text: string, kind: 'ok' | 'err'): void
  }>()

  /** 是否明文显示密钥 */
  const showKey = ref(false)

  /** 用户是否手动切到「输入标识」模式（拉到模型后仍想手填时用） */
  const manualMode = ref(false)

  /** 就近状态行：拉取的进度/结果，常驻显示直到下次拉取或切换模型 */
  const fetchState = ref<{ kind: 'loading' | 'ok' | 'err' | 'info'; text: string } | null>(null)

  /** 是否已拉到可用模型（决定给不给「下拉 / 手动」切换入口） */
  const hasRemote = computed(() => remoteModels.value.length > 0)

  /** 当前是否用下拉选择：有可用模型且未切到手动模式 */
  const useSelect = computed(() => hasRemote.value && !manualMode.value)

  /**
   * 下拉选项：拉取到的模型 + 当前已填但不在列表里的标识（置顶，标「当前」）。
   * 避免已保存的老模型标识在下拉里"消失"，选它不触发远端回填。
   */
  const modelOptions = computed<{ id: string; text: string }[]>(() => {
    const opts = remoteModels.value.map((m) => ({
      id: m.id,
      text: `${m.label ? `${m.id}（${m.label}）` : m.id}${m.contextLength ? ` · ${fmtCtx(m.contextLength)}` : ''}`
    }))
    const cur = draft.value?.modelId?.trim()
    if (cur && !remoteModels.value.some((m) => m.id === cur)) {
      opts.unshift({ id: cur, text: `${cur}（当前）` })
    }
    return opts
  })

  // 切换模型时复位手动模式与状态行（远端列表由 composable 在 select() 里清空）
  watch(selectedId, () => {
    manualMode.value = false
    fetchState.value = null
  })

  /** 点击「拉取模型」：就近状态行显示进度/结果；拉不到时自动切到手动填写 */
  async function onFetchModels(): Promise<void> {
    fetchState.value = { kind: 'loading', text: '正在拉取账号可用模型…' }
    const res = await fetchModels()
    // 被切换取消（空 message）：清掉状态行，静默
    if (!res.message) {
      fetchState.value = null
      return
    }
    if (res.ok) {
      fetchState.value = { kind: 'ok', text: `✓ ${res.message}，已在下拉中列出，请选择` }
      manualMode.value = false
    } else if (res.count === 0 && res.message.includes('未获取到')) {
      // 端点不支持列表：切到手动输入，给出清晰引导
      fetchState.value = { kind: 'info', text: '该端点未提供模型列表，请手动填写模型标识' }
      manualMode.value = true
    } else {
      fetchState.value = { kind: 'err', text: `✗ ${res.message}` }
    }
    // 冗余保底：底部 toast 仍发一份（成功/失败），照顾没注意到就近状态行的场景
    emit('notify', res.message, res.ok ? 'ok' : 'err')
  }

  /**
   * 从下拉选中一个模型：命中远端则自动回填，否则（选到「当前」项）只设标识
   * @param id 模型标识
   */
  function onPickModel(id: string): void {
    const m = remoteModels.value.find((x) => x.id === id)
    if (m) applyRemoteModel(m)
    else set('modelId', id)
  }

  /**
   * 格式化上下文长度为易读文本（如 128000 → 128K）
   * @param n token 数
   */
  function fmtCtx(n: number): string {
    if (n >= 1000) return `${Math.round(n / 1000)}K`
    return String(n)
  }

  /** 云端 provider 需要 API Key */
  const isCloud = computed(() => {
    const p = draft.value?.provider
    return p === 'openai' || p === 'claude' || p === 'gemini'
  })

  /** 当前 provider 的温度上限 */
  const tempMax = computed(() => tempMaxOf(draft.value?.provider ?? 'openai'))

  /** API 地址占位提示（按 provider，含版本段的完整示例） */
  const urlHint = computed(() => {
    const map: Record<ModelProvider, string> = {
      openai: 'https://api.openai.com/v1',
      claude: 'https://api.anthropic.com/v1',
      gemini: 'https://generativelanguage.googleapis.com/v1beta',
      ollama: 'http://localhost:11434/v1'
    }
    return map[draft.value?.provider ?? 'openai']
  })

  /** 地址提示里的「裸域名」示例（不含版本段），配合自动补全说明 */
  const urlOriginHint = computed(() => {
    const map: Record<ModelProvider, string> = {
      openai: 'https://api.openai.com',
      claude: 'https://api.anthropic.com',
      gemini: 'https://generativelanguage.googleapis.com',
      ollama: 'http://localhost:11434'
    }
    return map[draft.value?.provider ?? 'openai']
  })

  /** 自动补全的版本段（gemini 为 /v1beta，其余 /v1） */
  const urlSegHint = computed(() => (draft.value?.provider === 'gemini' ? '/v1beta' : '/v1'))

  /** 分组下拉选项 */
  const groupOptions: { value: ModelGroup; label: string }[] = [
    { value: 'general', label: '通用大模型' },
    { value: 'reasoning', label: '推理模型' },
    { value: 'code', label: '代码模型' },
    { value: 'vision', label: '视觉/多模态' },
    { value: 'embedding', label: '向量嵌入' },
    { value: 'rerank', label: '重排序' },
    { value: 'audio', label: '语音' },
    { value: 'custom', label: '自定义' }
  ]

  /** 取输入/选择框的值 */
  function val(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value
  }

  /**
   * 更新草稿的一个字段
   * @param key 字段名
   * @param value 值
   */
  function set<K extends keyof ModelConfig>(key: K, value: ModelConfig[K]): void {
    updateDraft({ [key]: value } as Partial<ModelConfig>)
  }

  /**
   * 更新草稿的数值字段（空值容错为 0，交由校验拦截）
   * @param key 数值字段名
   * @param e 输入事件
   */
  function setNum(key: 'maxContextLength' | 'temperature' | 'topP', e: Event): void {
    const n = Number(val(e))
    updateDraft({ [key]: Number.isFinite(n) ? n : 0 } as Partial<ModelConfig>)
  }
</script>

<style scoped>
  .config-panel {
    padding: 20px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .config-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 200px;
    font-size: 13px;
    color: var(--set-text-placeholder);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .panel-title {
    margin: 0 0 18px;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 16px;
  }

  .field-label {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .field-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .fetch-btn {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-primary);
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--set-primary);
    border-radius: 6px;
  }

  .fetch-btn:not(:disabled):hover {
    color: #fff;
    background: var(--set-primary);
  }

  .fetch-btn:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  /* 拉取中图标旋转，给「正在进行」的即时体感 */
  .fetch-btn .spin {
    animation: fetch-spin 0.9s linear infinite;
  }

  @keyframes fetch-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* 就近状态行：紧贴模型标识控件下方，常驻显示拉取进度/结果 */
  .fetch-state {
    display: flex;
    gap: 7px;
    align-items: center;
    margin-top: 2px;
    font-size: 12px;
    line-height: 1.4;
  }

  .fetch-state-dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .fetch-state.loading {
    color: var(--set-text-secondary);
  }

  .fetch-state.loading .fetch-state-dot {
    background: var(--set-primary);
    animation: fetch-pulse 1s ease-in-out infinite;
  }

  @keyframes fetch-pulse {
    0%,
    100% {
      opacity: 0.35;
    }
    50% {
      opacity: 1;
    }
  }

  .fetch-state.ok {
    color: var(--set-success);
  }

  .fetch-state.ok .fetch-state-dot {
    background: var(--set-success);
  }

  .fetch-state.err {
    color: var(--set-danger);
  }

  .fetch-state.err .fetch-state-dot {
    background: var(--set-danger);
  }

  .fetch-state.info {
    color: var(--set-text-secondary);
  }

  .fetch-state.info .fetch-state-dot {
    background: var(--set-text-placeholder);
  }

  /* 「手动填写 / 从列表选择」切换：低调的文字链接，右对齐不抢视觉 */
  .mode-link {
    align-self: flex-start;
    padding: 0;
    font-size: 12px;
    color: var(--set-primary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .mode-link:hover {
    text-decoration: underline;
  }

  /* 字段辅助说明（如 API 地址自动补全提示），比错误文案更弱的次要信息 */
  .field-hint {
    font-size: 12px;
    line-height: 1.4;
    color: var(--set-text-placeholder);
  }

  .req {
    font-style: normal;
    color: var(--set-danger);
  }

  .field-input {
    width: 100%;
    height: 42px;
    padding: 0 12px;
    font-size: 14px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .field-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .field-input.invalid {
    border-color: var(--set-danger);
  }

  .field-err {
    font-size: 12px;
    color: var(--set-danger);
  }

  .input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .eye-btn {
    position: absolute;
    right: 8px;
    display: flex;
    align-items: center;
    padding: 4px;
    color: var(--set-text-placeholder);
    cursor: pointer;
    background: none;
    border: none;
  }

  .input-suffix {
    position: absolute;
    right: 12px;
    font-size: 13px;
    color: var(--set-text-placeholder);
  }

  .slider-row {
    display: flex;
    gap: 16px;
    align-items: center;
  }

  .num-input {
    width: 96px;
    flex-shrink: 0;
  }

  .slider-wrap {
    flex: 1;
  }

  .slider {
    width: 100%;
    height: 4px;
    cursor: pointer;
    accent-color: var(--set-primary);
  }

  .slider-scale {
    display: flex;
    justify-content: space-between;
    margin-top: 2px;
    font-size: 11px;
    color: var(--set-text-placeholder);
  }

  .field-row {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .toggle {
    position: relative;
    flex-shrink: 0;
    width: 44px;
    height: 24px;
    padding: 0;
    cursor: pointer;
    background: var(--set-border-strong);
    border: none;
    border-radius: 999px;
    transition: background 0.2s;
  }

  .toggle.on {
    background: var(--set-primary);
  }

  .toggle-knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 20px;
    height: 20px;
    background: #fff;
    border-radius: 50%;
    transition: transform 0.2s;
  }

  .toggle.on .toggle-knob {
    transform: translateX(20px);
  }

  .toggle-text {
    font-size: 13px;
    color: var(--set-text-secondary);
  }
</style>
