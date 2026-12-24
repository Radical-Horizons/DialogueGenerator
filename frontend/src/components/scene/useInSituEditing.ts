import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/**
 * Ouverture d'un champ d'écriture sur place (`InSituTextField`, `InSituLineField`) : changer de
 * cible ou perdre le droit d'écrire ferme le champ dès ce rendu, et l'hôte suit l'état pour
 * « EN ÉCRITURE ».
 */
export function useInSituEditing(
  targetKey: string,
  readOnly: boolean,
  onEditingChange?: (editing: boolean) => void
): { active: boolean; open: () => void; close: () => void } {
  const [editingFor, setEditingFor] = useState<string | null>(null)
  const active = editingFor === targetKey && !readOnly

  useEffect(() => {
    if (editingFor !== null && (readOnly || editingFor !== targetKey)) setEditingFor(null)
  }, [editingFor, targetKey, readOnly])

  const onEditingChangeRef = useRef(onEditingChange)
  onEditingChangeRef.current = onEditingChange
  const reportedRef = useRef(false)
  useEffect(() => {
    if (reportedRef.current === active) return
    reportedRef.current = active
    onEditingChangeRef.current?.(active)
  }, [active])
  // Démonté ouvert (ligne retirée par un undo, nœud supprimé) : l'hôte doit lâcher « EN ÉCRITURE ».
  useEffect(
    () => () => {
      if (reportedRef.current) onEditingChangeRef.current?.(false)
    },
    []
  )

  const open = useCallback(() => setEditingFor(targetKey), [targetKey])
  const close = useCallback(() => setEditingFor(null), [])
  return { active, open, close }
}

/**
 * Sortie du champ par la perte du focus (`onBlur`). Un appui ailleurs retire le focus dès le
 * `mousedown` : fermer là replierait le champ, et la cible quitterait le pointeur avant le `click`.
 * Le champ attend donc le relâchement.
 */
export function useCloseOnBlur(
  active: boolean,
  fieldRef: RefObject<HTMLElement>,
  close: () => void
): () => void {
  const pointerHeldRef = useRef(false)
  const closeOnReleaseRef = useRef(false)

  useEffect(() => {
    if (!active) return
    let timer: number | undefined
    const onPress = () => {
      pointerHeldRef.current = true
    }
    const onRelease = () => {
      pointerHeldRef.current = false
      if (!closeOnReleaseRef.current) return
      closeOnReleaseRef.current = false
      // Mêmes deux tours que le `click` rejoué (`InSituLineField`), posés après lui : il est déjà traité.
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = window.setTimeout(() => {
          if (document.activeElement !== fieldRef.current) close()
        }, 0)
      }, 0)
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    return () => {
      window.clearTimeout(timer)
      pointerHeldRef.current = false
      closeOnReleaseRef.current = false
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
    }
  }, [active, close, fieldRef])

  return useCallback(() => {
    if (pointerHeldRef.current) closeOnReleaseRef.current = true
    else close()
  }, [close])
}
