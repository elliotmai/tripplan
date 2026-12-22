import { createContext, useContext } from 'react'

export const ToastCtx = createContext(() => {})
// toast('Saved') or toast('Deleted', { undo: async () => {...} })
export const useToast = () => useContext(ToastCtx)
