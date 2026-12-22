import { useCallback, useEffect, useRef, useState } from 'react'
import { ToastCtx } from './useToast'

// toast('Saved') or toast('Deleted', { undo: async () => {...} }). One at a time.
export function ToastProvider({ children }) {
  const [t, setT] = useState(null)
  const timer = useRef(0)
  const toast = useCallback((msg, opts = {}) => {
    clearTimeout(timer.current)
    setT({ msg, undo: opts.undo || null, id: Math.random() })
    timer.current = setTimeout(() => setT(null), opts.undo ? 9000 : 4000)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {t && (
        <div className="hx-toast" role="status" aria-live="polite" key={t.id}>
          <span>{t.msg}</span>
          {t.undo && (
            <button type="button" onClick={async () => { clearTimeout(timer.current); setT(null); await t.undo() }}>Undo</button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  )
}
