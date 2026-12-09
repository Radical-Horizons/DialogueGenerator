import { useCallback, useState } from 'react'

/**
 * Champs en écriture d'un hôte (carte, bloc de script) : réplique et réponses partagent un seul
 * état « EN ÉCRITURE ». Un ensemble plutôt qu'un booléen : passer d'un champ à l'autre peut
 * signaler l'entrée du suivant avant la sortie du précédent.
 */
export function useEditingFields(): {
  editing: boolean
  onFieldEditingChange: (field: string, editing: boolean) => void
  resetEditingFields: () => void
} {
  const [fields, setFields] = useState<ReadonlySet<string>>(() => new Set())
  const onFieldEditingChange = useCallback((field: string, editing: boolean) => {
    setFields((previous) => {
      if (previous.has(field) === editing) return previous
      const next = new Set(previous)
      if (editing) next.add(field)
      else next.delete(field)
      return next
    })
  }, [])
  const resetEditingFields = useCallback(() => {
    setFields((previous) => (previous.size === 0 ? previous : new Set()))
  }, [])
  return { editing: fields.size > 0, onFieldEditingChange, resetEditingFields }
}
