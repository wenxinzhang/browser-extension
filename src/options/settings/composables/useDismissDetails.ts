/**
 * 让原生 <details> 下拉在「点击外部」或「按 Esc」时自动收起。
 *
 * 背景：行内「更多」菜单用原生 <details> 实现（零依赖下拉）。
 * 原生 <details> 只在「再次点击 summary」或「打开同 name 的另一个 details」时收起，
 * 点击页面空白处不会关闭；且 name 互斥组需 Chrome 120+，低版本会静默失效。
 * 本组合式函数监听 details 的原生 toggle 事件：展开时才在 document 上挂
 * pointerdown/keydown 监听，点到菜单外部或按 Esc 即收起，收起后卸载监听。
 * 由此同时覆盖「点空白收起」与「跨行互斥」（点其他行按钮先关旧菜单），
 * 兼容 manifest 声明的 Chrome 116+。
 *
 * @param menuEl 指向 <details> 元素的 ref（收起时会置 open = false）
 */
import { onBeforeUnmount, watch, type Ref } from 'vue'

export function useDismissDetails(menuEl: Ref<HTMLDetailsElement | null>): void {
  /** 点到 details 之外则收起 */
  function onPointerDown(e: PointerEvent): void {
    const el = menuEl.value
    if (el?.open && !el.contains(e.target as Node)) el.open = false
  }

  /** Esc 收起并把焦点还给触发按钮 */
  function onKeyDown(e: KeyboardEvent): void {
    const el = menuEl.value
    if (e.key === 'Escape' && el?.open) {
      el.open = false
      el.querySelector<HTMLElement>('summary')?.focus()
    }
  }

  function bindGlobal(): void {
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
  }

  function unbindGlobal(): void {
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('keydown', onKeyDown)
  }

  /** 仅在菜单展开期间挂全局监听，避免每行常驻 document 级 handler */
  function onToggle(): void {
    if (menuEl.value?.open) bindGlobal()
    else unbindGlobal()
  }

  // details 元素挂载后绑定原生 toggle 事件（DOM 的 open 变化非 Vue 响应式，
  // 必须靠 toggle 事件感知展开/收起）。ref 变化时迁移监听：解绑旧元素的
  // toggle，并卸掉可能悬挂的全局监听（旧元素若在展开态被 v-if 移除，不会
  // 派发关闭 toggle），再绑定新元素。
  const stop = watch(
    menuEl,
    (el, prev) => {
      if (prev) {
        prev.removeEventListener('toggle', onToggle)
        if (!el) unbindGlobal()
      }
      el?.addEventListener('toggle', onToggle)
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    stop()
    menuEl.value?.removeEventListener('toggle', onToggle)
    unbindGlobal()
  })
}
