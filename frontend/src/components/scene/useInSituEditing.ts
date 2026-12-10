import { useCallback, useEffect, useRef, useState } from 'react'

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
