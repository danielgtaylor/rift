import { useLayoutEffect, useRef } from 'react'

// Keep Tab in the dialog even when the focused action disappears (for
// example, the last bar was removed or the export just started).
export function useDialogFocus() {
  const ref = useRef<HTMLDivElement>(null)
  const origin = useRef(document.activeElement)
  useLayoutEffect(() => {
    const panel = ref.current!
    const previous = origin.current
    const controls = () =>
      Array.from(panel.querySelectorAll<HTMLElement>('button, input, select, summary, [tabindex]')).filter(
        (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length,
      )
    if (!panel.contains(document.activeElement)) {
      controls()
        .find((el) => !el.matches('.tips-button'))
        ?.focus({ preventScroll: true })
    }
    function tab(event: KeyboardEvent) {
      if (event.key !== 'Tab' || event.defaultPrevented) return
      if (Array.from(document.querySelectorAll('[role="dialog"]')).at(-1) !== panel) return
      const items = controls()
      const first = items[0]
      const last = items.at(-1)
      const active = document.activeElement
      if (panel.contains(active) && active !== (event.shiftKey ? first : last)) return
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next?.focus()
    }
    document.addEventListener('keydown', tab)
    return () => {
      document.removeEventListener('keydown', tab)
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  return ref
}
