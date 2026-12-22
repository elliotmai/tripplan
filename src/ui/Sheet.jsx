import { useEffect, useRef, useId } from 'react'
import { createPortal } from 'react-dom'
import { X } from '@phosphor-icons/react'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

// Bottom sheet on a phone, right-hand drawer on a laptop. Escape and the
// scrim close it, focus moves in and returns to where it was, Tab stays inside.
export default function Sheet({ title, subtitle, onClose, children, wide = false }) {
  const ref = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const prev = document.activeElement
    const el = ref.current
    const first = el?.querySelector('[data-focus]') || el
    first?.focus({ preventScroll: true })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      if (prev && prev.isConnected) prev.focus?.({ preventScroll: true })
    }
  }, [])

  function onKeyDown(e) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); return }
    if (e.key !== 'Tab') return
    const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null)
    if (!items.length) return
    const a = items[0], z = items[items.length - 1]
    if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); z.focus() }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
  }

  return createPortal(
    <>
      <div className="hx-scrim" onClick={onClose} />
      <div ref={ref} className={`hx-sheet ${wide ? 'hx-wide' : ''}`} role="dialog" aria-modal="true"
        aria-labelledby={title ? titleId : undefined} tabIndex={-1} onKeyDown={onKeyDown}>
        <button type="button" className="hx-x" onClick={onClose} aria-label="Close"><X className="hx-ic" weight="bold" /></button>
        {title && <h2 id={titleId}>{title}</h2>}
        {subtitle && <p className="hx-muted" style={{ marginTop: 6 }}>{subtitle}</p>}
        {children}
      </div>
    </>,
    document.body,
  )
}
