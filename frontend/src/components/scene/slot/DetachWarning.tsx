/** Avertissement avant une génération payée qui détacherait les suites de la réplique (`detachWarningStore`). */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useDetachWarningStore } from '../../../store/detachWarningStore'
import { ConfirmDialog } from '../../shared'
import { layer } from '../../../theme/layers'

export function DetachWarning() {
  const question = useDetachWarningStore((s) => s.question)
  const answer = useDetachWarningStore((s) => s.answer)
  // Scène quittée pendant la question : rien ne part.
  useEffect(() => () => useDetachWarningStore.getState().answer(false), [])
  if (!question) return null
  const many = question.count > 1
  const links = many ? `Ses ${question.count} suites ne seront plus reliées` : 'Sa suite ne sera plus reliée'
  return createPortal(
    // Au-dessus de « Comparer les options », d'où part aussi une variante.
    <div style={{ position: 'relative', zIndex: layer.comparisonConfirm }}>
      <ConfirmDialog
        isOpen
        title={many ? `Détacher ${question.count} suites ?` : 'Détacher la suite ?'}
        message={
          question.reversible
            ? `La nouvelle version aura ses propres réponses. ${links}. Revenir à la version actuelle rétablit ${many ? 'les liens' : 'le lien'}.`
            : `La nouvelle version aura ses propres réponses. ${links} ; ${many ? 'elles restent' : 'elle reste'} dans la scène.`
        }
        confirmLabel="Générer"
        initialFocus="cancel"
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      />
    </div>,
    document.body,
  )
}
