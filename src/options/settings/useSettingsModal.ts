/**
 * 设置页模态态 composable
 *
 * 记录当前是否有页内模态弹层打开（如"删除确认""放弃改动确认"）。
 * 布局根据此把整个设置界面（侧边栏 + 主体）设为 inert，形成真正的模态焦点约束：
 * 弹层打开期间键盘无法 Tab 到背景任何控件（含侧边栏导航），只能在弹层内操作。
 * 弹层本身 teleport 到 body、位于布局根之外，故不受 inert 影响仍可交互。
 *
 * 用计数而非布尔：允许多个弹层并存/嵌套时正确累计，全部关闭才解除 inert。
 * 模块级单例：整个 options 页共享同一份模态态。
 */
import { ref, computed, watch, onUnmounted, type ComputedRef } from 'vue'

/** 当前打开的模态弹层数量 */
const openCount = ref(0)

/** 是否有模态弹层打开 */
const modalOpen: ComputedRef<boolean> = computed(() => openCount.value > 0)

/** 标记一个弹层已打开 */
function openModal(): void {
  openCount.value += 1
}

/** 标记一个弹层已关闭（下限 0，避免误减为负） */
function closeModal(): void {
  openCount.value = Math.max(0, openCount.value - 1)
}

/**
 * 让某个响应式"是否打开"与全局模态计数保持同步。必须在组件 setup 阶段调用
 * （内部用了 watch/onUnmounted）。传入返回 boolean 的取值函数（如 () => !!confirm.value）；
 * 组件卸载时若仍处于打开态会自动补一次关闭，避免 inert 卡死。
 * @param isOpen 取当前弹层是否打开
 */
function bindModal(isOpen: () => boolean): void {
  let counted = false
  watch(
    isOpen,
    (open) => {
      if (open && !counted) {
        openModal()
        counted = true
      } else if (!open && counted) {
        closeModal()
        counted = false
      }
    },
    { immediate: true }
  )
  onUnmounted(() => {
    if (counted) {
      closeModal()
      counted = false
    }
  })
}

/** 设置页模态态 composable */
export function useSettingsModal() {
  return { modalOpen, openModal, closeModal, bindModal }
}
