import { useEffect } from 'react'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import type { UseToastFn } from '../store/toastStore'

/** Montre une seule fois l'avertissement laissé par une génération qui a perdu du contexte. */
export function useContextDroppingToast(toast: UseToastFn): void {
  const warning = useTemplateSessionStore((s) => s.contextDroppingWarning)
  const setWarning = useTemplateSessionStore((s) => s.setContextDroppingWarning)

  useEffect(() => {
    if (!warning) return
    toast(warning, 'warning')
    setWarning(null)
  }, [warning, toast, setWarning])
}
