/**
 * Puce « ■ FIN » d'une réponse terminée exprès (story 20.8 lot B), carte et bloc du Script : un clic
 * la retire, une étape d'undo. Invité ou sans droit : elle se lit seulement. « ■ Fin », qui la pose,
 * est dans `choiceRowGestures`.
 */
import type { CSSProperties } from 'react'
import { INTENDED_END_LABEL } from '../../utils/graphChoiceLabels'
import { setIntendedEnd } from './choiceRowGestures'

/** Puce « ■ FIN » : un bouton qui retire la fin, ou un simple libellé en lecture seule. */
export function IntendedEndChip({
  nodeId,
  choiceKey,
  num,
  readOnly,
  className,
  style,
}: {
  nodeId: string
  choiceKey: string
  /** Numéro affiché de la réponse (« 01 »). */
  num: string
  readOnly: boolean
  className?: string
  style: CSSProperties
}) {
  if (readOnly) {
    return (
      <span data-testid="intended-end-chip" style={style}>
        {INTENDED_END_LABEL}
      </span>
    )
  }
  const label = `Retirer la fin de la réponse ${num}`
  return (
    <button
      type="button"
      className={className}
      data-testid="intended-end-chip"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation()
        setIntendedEnd(nodeId, choiceKey, false)
      }}
      onKeyDown={(event) => event.stopPropagation()}
      style={style}
    >
      {INTENDED_END_LABEL}
    </button>
  )
}
