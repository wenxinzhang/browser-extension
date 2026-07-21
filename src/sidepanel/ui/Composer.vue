<!--
  输入区
  较高的多行输入框：文本域在上，底部一行左侧文档/语音/图片图标、右侧发送/停止，底部对齐。
  输入 `/` 弹命令补全菜单；Enter 发送、Shift+Enter 换行；生成中显示停止。
  多模态（文档/语音/图片）能力未接入，保留事件与 UI，点击时由父级提示「即将支持」。
-->
<template>
  <div class="composer">
    <CommandMenu @pick="onPickCommand" />

    <textarea
      ref="textareaRef"
      v-model="text"
      class="composer-input"
      rows="1"
      aria-label="向智能体提问"
      :placeholder="placeholder || '请输入您的问题，例如：如何优化模型训练效率？（输入 / 唤起命令）'"
      @keydown="onKeydown"
      @input="onInput"
    ></textarea>

    <div class="composer-bottom">
      <div class="composer-tools">
        <button class="tool-btn" type="button" aria-label="上传文档" title="上传文档" @click="emit('tool', 'file')">
          <FileIcon :size="18" />
        </button>
        <button class="tool-btn" type="button" aria-label="语音输入" title="语音输入" @click="emit('tool', 'mic')">
          <MicIcon :size="18" />
        </button>
        <button class="tool-btn" type="button" aria-label="上传图片" title="上传图片" @click="emit('tool', 'image')">
          <ImageIcon :size="18" />
        </button>
      </div>

      <button
        v-if="!generating"
        class="send-btn"
        type="button"
        :disabled="!text.trim()"
        aria-label="发送"
        title="发送"
        @click="onSend"
      >
        <SendIcon :size="18" />
      </button>
      <button v-else class="send-btn send-btn-stop" type="button" aria-label="停止" title="停止" @click="emit('stop')">
        <StopIcon :size="16" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, nextTick } from 'vue'
  import CommandMenu from './CommandMenu.vue'
  import { FileIcon, MicIcon, ImageIcon, SendIcon, StopIcon } from './icons'
  import { useCommands } from '../composables/useCommands'
  import { useInputHistory } from '../composables/useInputHistory'
  import type { CommandItem } from '../commands/registry'

  const props = defineProps<{ generating: boolean; placeholder?: string }>()
  const emit = defineEmits<{ send: [text: string]; stop: []; tool: [name: 'file' | 'mic' | 'image'] }>()

  const text = ref('')
  const textareaRef = ref<HTMLTextAreaElement | null>(null)

  const { menuOpen, updateMenu, closeMenu, moveUp, moveDown, activeCommand } = useCommands()
  const { add: pushHistory, prev: histPrev, next: histNext, resetNav: histReset } = useInputHistory()

  /** 发送当前文本（命令与否交由父级 runInput 判定） */
  function onSend(): void {
    const value = text.value.trim()
    if (!value || props.generating) return
    emit('send', value)
    pushHistory(value)
    text.value = ''
    closeMenu()
    nextTick(autoGrow)
  }

  /** 输入变化：退出历史浏览态 + 自适应高度 + 更新命令菜单 */
  function onInput(): void {
    histReset()
    autoGrow()
    updateMenu(text.value)
  }

  /**
   * 选择一条命令：需要参数的补全触发词并留焦，无参的直接发送执行
   * @param item 命令项
   */
  function applyCommand(item: CommandItem): void {
    if (item.takesArg) {
      text.value = `${item.trigger} `
      closeMenu()
      nextTick(() => {
        autoGrow()
        textareaRef.value?.focus()
      })
    } else {
      // 无参命令：直接以触发词发送，父级 runInput 解析并执行
      emit('send', item.trigger)
      text.value = ''
      closeMenu()
      nextTick(autoGrow)
    }
  }

  /** 点击菜单项 */
  function onPickCommand(item: CommandItem): void {
    applyCommand(item)
  }

  /** 键盘处理：菜单开启时拦截上下/Enter/Tab/Esc，否则 Enter 发送 */
  function onKeydown(e: KeyboardEvent): void {
    if (menuOpen.value) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveDown()
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveUp()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        closeMenu()
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) {
        const cmd = activeCommand()
        if (cmd) {
          e.preventDefault()
          applyCommand(cmd)
          return
        }
      }
    }

    // 菜单关闭时：光标在首/末行且无选区，上下键翻阅历史输入（shell 风格）
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.isComposing) {
      const el = textareaRef.value
      if (el && el.selectionStart === el.selectionEnd) {
        const pos = el.selectionStart
        const val = el.value
        // 返回 null（已到最早 / 处于草稿态）时不 preventDefault，放行光标默认移动
        // pos===0 需显式判首行：lastIndexOf 的负 fromIndex 会被钳成 0，漏判以换行开头的情形
        if (e.key === 'ArrowUp' && (pos === 0 || val.lastIndexOf('\n', pos - 1) === -1)) {
          const h = histPrev(val)
          if (h !== null) {
            e.preventDefault()
            applyHistory(h)
          }
          return
        }
        if (e.key === 'ArrowDown' && val.indexOf('\n', pos) === -1) {
          const h = histNext()
          if (h !== null) {
            e.preventDefault()
            applyHistory(h)
          }
          return
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      onSend()
    }
  }

  /** 把历史条目填入文本域：程序化赋值不触发 @input，故手动收尾并把光标移到末尾 */
  function applyHistory(value: string): void {
    text.value = value
    closeMenu()
    nextTick(() => {
      autoGrow()
      const el = textareaRef.value
      if (el) {
        el.focus()
        el.selectionStart = el.selectionEnd = value.length
      }
    })
  }

  /** 文本域高度自适应内容（上限见 CSS max-height） */
  function autoGrow(): void {
    const el = textareaRef.value
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
</script>

<style scoped>
  .composer {
    position: relative;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    /* 输入区整体高度下调约三分之一（124px → ~92px） */
    min-height: 56px;
    padding: 8px 12px 6px;
    /* 底部配置栏已移除，输入区成为最底部元素，补一段下留白避免贴住视口下沿 */
    margin: 8px 10px 12px;
    background: var(--ag-card-bg);
    border: 1px solid var(--ag-border-strong);
    border-radius: var(--ag-radius-lg, 14px);
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }

  .composer:focus-within {
    border-color: var(--ag-primary);
    box-shadow: 0 0 0 3px var(--ag-primary-light);
  }

  .composer-input {
    display: block;
    flex: 1;
    width: 100%;
    /* 单行起始高度下调（64px → 38px），随内容自增至上限 */
    min-height: 38px;
    max-height: 160px;
    padding: 0;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.6;
    color: var(--ag-text-primary);
    resize: none;
    background: none;
    border: none;
  }

  .composer-input:focus {
    outline: none;
  }

  .composer-input::placeholder {
    color: var(--ag-text-placeholder);
  }

  .composer-bottom {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    margin-top: 6px;
  }

  .composer-tools {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .tool-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    color: var(--ag-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .tool-btn:hover {
    color: var(--ag-primary);
    background: var(--ag-primary-light);
  }

  .send-btn {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 32px;
    color: #fff;
    cursor: pointer;
    background: var(--ag-primary);
    border: none;
    border-radius: 10px;
  }

  .send-btn:hover:not(:disabled) {
    background: var(--ag-primary-hover);
  }

  .send-btn:disabled {
    cursor: default;
    background: var(--ag-text-placeholder);
  }

  .send-btn-stop {
    background: var(--ag-danger);
  }

  .send-btn-stop:hover {
    background: var(--ag-danger);
    opacity: 0.9;
  }
</style>
