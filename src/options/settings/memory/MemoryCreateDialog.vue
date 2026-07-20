<!--
  新建记忆文件弹层
  表单：名称(.md 校验)/说明/类型/初始内容/启用/敏感级/风险/模型自动更新/需确认。
  teleport 到 body，位于设置布局根之外（不受 inert 影响）。校验交给服务层，错误就地展示。
-->
<template>
  <teleport to="body">
    <div class="dialog-mask" @click.self="$emit('close')">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="新建记忆文件">
        <h3 class="dialog-title">新建记忆文件</h3>

        <div class="form">
          <label class="field">
            <span class="field-label">文件名（需以 .md 结尾）</span>
            <input v-model="name" class="field-input" type="text" placeholder="如 project-notes.md" />
          </label>

          <label class="field">
            <span class="field-label">说明</span>
            <input v-model="description" class="field-input" type="text" placeholder="一句话描述用途" />
          </label>

          <div class="field-row">
            <label class="field">
              <span class="field-label">类型</span>
              <select v-model="type" class="field-input">
                <option value="custom">自定义</option>
                <option value="project">项目记忆</option>
                <option value="skill">技能记忆</option>
                <option value="tool">工具记忆</option>
                <option value="user">用户记忆</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">风险等级</span>
              <select v-model="riskLevel" class="field-input">
                <option v-for="r in RISKS" :key="r" :value="r">{{ r }}</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">敏感级</span>
              <select v-model="sensitivity" class="field-input">
                <option value="public">公开</option>
                <option value="internal">内部</option>
                <option value="confidential">机密</option>
                <option value="restricted">受限</option>
              </select>
            </label>
          </div>

          <label class="field">
            <span class="field-label">初始内容（Markdown，可空）</span>
            <textarea v-model="content" class="field-textarea" rows="6" placeholder="# 标题&#10;- 要点"></textarea>
          </label>

          <div class="switch-row-group">
            <label class="switch-row">
              <input v-model="enabled" type="checkbox" />
              <span>创建后启用</span>
            </label>
            <label class="switch-row">
              <input v-model="allowModelWrite" type="checkbox" />
              <span>允许模型自动更新</span>
            </label>
            <label class="switch-row">
              <input v-model="requireConfirmation" type="checkbox" />
              <span>写入前需确认</span>
            </label>
          </div>

          <p v-if="localError" class="form-error" role="alert">{{ localError }}</p>
        </div>

        <div class="dialog-actions">
          <button class="btn-cancel" type="button" @click="$emit('close')">取消</button>
          <button class="btn-ok" type="button" :disabled="saving" @click="onCreate">
            {{ saving ? '创建中…' : '创建' }}
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import type { MemoryFileType, MemoryRiskLevel, MemorySensitivity } from '../../../core/types'
  import { useMemoryCenter } from './useMemoryCenter'

  const emit = defineEmits<{
    (e: 'close'): void
  }>()

  const { createFile } = useMemoryCenter()

  /** 风险等级选项 */
  const RISKS: MemoryRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

  // 表单字段
  const name = ref('')
  const description = ref('')
  const type = ref<MemoryFileType>('custom')
  const riskLevel = ref<MemoryRiskLevel>('L0')
  const sensitivity = ref<MemorySensitivity>('internal')
  const content = ref('')
  const enabled = ref(true)
  const allowModelWrite = ref(false)
  const requireConfirmation = ref(true)

  /** 就地错误 */
  const localError = ref<string | null>(null)
  /** 保存中 */
  const saving = ref(false)

  /** 提交创建（服务层做文件名/密钥/大小校验，失败就地展示） */
  async function onCreate(): Promise<void> {
    localError.value = null
    saving.value = true
    try {
      const created = await createFile({
        name: name.value,
        description: description.value,
        type: type.value,
        riskLevel: riskLevel.value,
        sensitivity: sensitivity.value,
        content: content.value,
        enabled: enabled.value
      })
      if (created) {
        emit('close')
      } else {
        // createFile 内部经 guard 捕获；此处兜底提示（错误详情已在页头 error 条）
        localError.value = '创建失败，请检查文件名或内容后重试。'
      }
    } finally {
      saving.value = false
    }
  }
</script>

<style scoped>
  .dialog-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgb(0 0 0 / 40%);
  }

  .dialog {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 560px;
    max-width: 100%;
    max-height: 90vh;
    padding: 24px;
    overflow-y: auto;
    background: var(--set-card-bg);
    border-radius: 14px;
  }

  .dialog-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }

  .field-label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .field-input,
  .field-textarea {
    width: 100%;
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .field-textarea {
    resize: vertical;
  }

  .field-input:focus,
  .field-textarea:focus {
    background: var(--set-card-bg);
    border-color: var(--set-primary);
    outline: none;
  }

  .switch-row-group {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }

  .switch-row {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .form-error {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 8px;
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }

  .btn-cancel {
    padding: 8px 16px;
    font-size: 13px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .btn-ok {
    padding: 8px 18px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .btn-ok:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
</style>
