<!--
  模型能力配置面板（右栏上）
  5 项能力复选：对话/代码生成/函数调用/多模态/长文本。绑定 draft.capabilities。
  这些开关参与运行时校验（如多模态决定能否上传图片），非纯展示。
-->
<template>
  <section v-if="draft" class="cap-panel">
    <h2 class="panel-title">模型能力配置</h2>

    <label v-for="c in caps" :key="c.key" class="cap-item">
      <input type="checkbox" :checked="draft.capabilities[c.key]" @change="toggle(c.key, $event)" />
      <span class="cap-text">
        <span class="cap-name">{{ c.name }}</span>
        <span class="cap-desc">{{ c.desc }}</span>
      </span>
    </label>
  </section>
</template>

<script setup lang="ts">
  import type { ModelCapabilities } from '../../core/types'
  import { useModelSettings } from '../../sidepanel/composables/useModelSettings'

  const { draft, updateDraft } = useModelSettings()

  /** 能力项定义 */
  const caps: { key: keyof ModelCapabilities; name: string; desc: string }[] = [
    { key: 'chat', name: '对话能力', desc: '支持自然语言对话与问答' },
    { key: 'codeGeneration', name: '代码生成', desc: '支持代码生成与补全' },
    { key: 'functionCalling', name: '函数调用', desc: '支持工具与 API 函数调用' },
    { key: 'multimodal', name: '多模态理解', desc: '支持图像、文档等多模态输入' },
    { key: 'longContext', name: '长文本处理', desc: '支持超长文本理解与生成' }
  ]

  /**
   * 切换一项能力
   * @param key 能力字段
   * @param e change 事件
   */
  function toggle(key: keyof ModelCapabilities, e: Event): void {
    if (!draft.value) return
    const checked = (e.target as HTMLInputElement).checked
    updateDraft({ capabilities: { ...draft.value.capabilities, [key]: checked } })
  }
</script>

<style scoped>
  .cap-panel {
    padding: 20px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .panel-title {
    margin: 0 0 16px;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .cap-item {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 10px 0;
    cursor: pointer;
  }

  .cap-item input {
    margin-top: 2px;
    accent-color: var(--set-primary);
  }

  .cap-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .cap-name {
    font-size: 14px;
    color: var(--set-text-primary);
  }

  .cap-desc {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }
</style>
