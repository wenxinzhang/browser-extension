<!--
  标签输入：回车/逗号新增，点击 × 删除。v-model 绑定 string[]。
  用于域名/目录/角色/部门等自由文本集合。
-->
<template>
  <div class="tag-input" @click="focusInput">
    <span v-for="(tag, i) in modelValue" :key="i" class="tag">
      {{ tag }}
      <button class="tag-x" type="button" aria-label="移除" @click.stop="remove(i)">
        <CloseIcon :size="12" />
      </button>
    </span>
    <input
      ref="inputEl"
      v-model="text"
      class="tag-field"
      :placeholder="modelValue.length ? '' : placeholder"
      @keydown.enter.prevent="commit"
      @keydown="onKey"
      @blur="commit"
    />
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import { CloseIcon } from '../../../../sidepanel/ui/icons'

  const props = defineProps<{ modelValue: string[]; placeholder?: string }>()
  const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

  const text = ref('')
  const inputEl = ref<HTMLInputElement | null>(null)

  function focusInput(): void {
    inputEl.value?.focus()
  }

  /** 逗号也触发提交 */
  function onKey(e: KeyboardEvent): void {
    if (e.key === ',') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Backspace' && !text.value && props.modelValue.length) {
      // 空输入时退格删末尾标签
      remove(props.modelValue.length - 1)
    }
  }

  /** 提交当前输入为标签（去空、去重） */
  function commit(): void {
    const v = text.value.trim()
    text.value = ''
    if (!v || props.modelValue.includes(v)) return
    emit('update:modelValue', [...props.modelValue, v])
  }

  /** 删除第 i 个标签 */
  function remove(i: number): void {
    const next = props.modelValue.slice()
    next.splice(i, 1)
    emit('update:modelValue', next)
  }
</script>

<style scoped>
  .tag-input {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 36px;
    padding: 5px 8px;
    cursor: text;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .tag-input:focus-within {
    border-color: var(--set-primary);
  }

  .tag {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    height: 24px;
    padding: 0 4px 0 9px;
    font-size: 12px;
    color: var(--set-text-primary);
    background: var(--set-hover-bg);
    border-radius: 6px;
  }

  .tag-x {
    display: inline-flex;
    padding: 2px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 4px;
  }

  .tag-x:hover {
    color: var(--set-danger);
  }

  .tag-field {
    flex: 1;
    min-width: 120px;
    height: 24px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: none;
    border: none;
    outline: none;
  }
</style>
