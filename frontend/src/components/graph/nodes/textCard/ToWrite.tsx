import type { CSSProperties } from 'react'
import type { TestOutcomeHandle } from '../../../../utils/graphEdgeBuilders'
import { chainStopProps } from '../../../scene/fieldChain'
import { openCardWriteSlot } from '../../../scene/slot/slotModel'
import { stopPropagation } from './cardGestures'

/**
 * « À ÉCRIRE » ouvre l'emplacement à écrire (`openCardWriteSlot`, story 20.11) : celui de la
 * réponse sans test, de la ligne d'issue, ou le groupe des issues vides (« 4 ISSUES », lot D).
 * Texte seul pour qui ne peut pas écrire.
 */
export function ToWrite({
  nodeId,
  choiceIndex,
  outcome,
  what,
  readOnly,
  style,
}: {
  nodeId: string
  choiceIndex: number
  /** Issue seule à écrire (ligne d'issue, story 20.8 lot B) ; absente : toutes les issues vides. */
  outcome?: TestOutcomeHandle
  /** Ce qui reste à écrire : « la suite de la réponse 01 ». */
  what: string
  readOnly: boolean
  style?: CSSProperties
}) {
  if (readOnly) {
    return (
      <span data-testid="text-card-to-write" style={style}>
        À ÉCRIRE
      </span>
    )
  }
  return (
    <button
      type="button"
      className="nodrag nopan"
      data-testid="text-card-to-write"
      tabIndex={-1}
      {...chainStopProps}
      aria-label={`À écrire : ${what}`}
      title={`Écrire ${what}`}
      onClick={(event) => {
        event.stopPropagation()
        openCardWriteSlot(nodeId, choiceIndex, outcome ?? null)
      }}
      onKeyDown={stopPropagation}
      style={{
        flex: 'none',
        padding: 0,
        border: 'none',
        background: 'transparent',
        font: 'inherit',
        letterSpacing: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        ...style,
      }}
    >
      À ÉCRIRE
    </button>
  )
}
