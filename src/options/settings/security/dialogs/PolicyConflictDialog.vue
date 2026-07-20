<!--
  策略冲突提示弹窗（保存/启用前检测到冲突时弹出）
  列出全部冲突项；用户可「仍然保存」强制继续，或「返回修改」取消。
-->
<template>
  <teleport to="body">
    <div class="mask" @click.self="emit('cancel')">
      <div class="box" role="dialog" aria-modal="true" aria-label="策略冲突">
        <header class="head">
          <AlertTriangleIcon :size="18" class="warn-icon" />
          <h3 class="title">检测到策略冲突</h3>
        </header>
        <div class="body">
          <p class="lead">保存前发现该策略与现有策略存在以下冲突，请确认：</p>
          <ul class="list">
            <li v-for="(c, i) in conflicts" :key="i" class="item">
              <span class="type-tag">{{ typeLabel(c.type) }}</span>
              <span class="msg">{{ c.message }}</span>
            </li>
          </ul>
        </div>
        <footer class="foot">
          <button class="btn-ghost" type="button" @click="emit('cancel')">返回修改</button>
          <button class="btn-danger" type="button" @click="emit('confirm')">仍然保存</button>
        </footer>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import type { PolicyConflict } from '../policyFilter'
  import { AlertTriangleIcon } from '../../../../sidepanel/ui/icons'

  defineProps<{ conflicts: PolicyConflict[] }>()
  const emit = defineEmits<{ cancel: []; confirm: [] }>()

  /** 冲突类型中文 */
  function typeLabel(type: PolicyConflict['type']): string {
    switch (type) {
      case 'duplicate_priority':
        return '优先级重复'
      case 'allow_deny':
        return '动作对立'
      case 'scope_overlap':
        return '范围重叠'
      default:
        return '冲突'
    }
  }
</script>

<style scoped>
  .mask {
    position: fixed;
    inset: 0;
    z-index: 1100;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 32%);
  }

  .box {
    display: flex;
    flex-direction: column;
    width: 460px;
    max-width: calc(100vw - 32px);
    background: var(--set-card-bg);
    border-radius: 12px;
    box-shadow: 0 12px 48px rgb(0 0 0 / 20%);
  }

  .head {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 16px 20px;
    border-bottom: 1px solid var(--set-border);
  }

  .warn-icon {
    color: var(--set-danger);
  }

  .title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .body {
    padding: 16px 20px;
  }

  .lead {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }

  .type-tag {
    flex-shrink: 0;
    padding: 2px 8px;
    font-size: 11px;
    color: var(--set-danger);
    background: rgba(220, 38, 38, 0.1);
    border-radius: 6px;
  }

  .msg {
    font-size: 13px;
    line-height: 1.5;
    color: var(--set-text-primary);
  }

  .foot {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding: 14px 20px;
    border-top: 1px solid var(--set-border);
  }

  .btn-ghost,
  .btn-danger {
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

  .btn-danger {
    color: #fff;
    background: var(--set-danger);
    border: none;
  }
</style>
