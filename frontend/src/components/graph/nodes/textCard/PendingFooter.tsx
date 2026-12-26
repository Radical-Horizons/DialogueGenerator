import { useState, type CSSProperties, type MouseEvent } from 'react'
import { useGeneratedProvenance, useReplyOptions, useWriteSlotStore } from '../../../../store/writeSlotStore'
import { generatedCostLabel } from '../../../../store/writeSlot/model'
import { sourceOfNode } from '../../../../store/writeSlot/targets'
import { useGraphStore } from '../../../../store/graphStore'
import { redesignHairline } from '../../../../theme/redesignTokens'
import { useTouchDensity } from '../../../scene/choiceRowGestures'
import { chainStopProps } from '../../../scene/fieldChain'
import { OptionsActions } from '../../../scene/slot/OptionsBar'
import { RedoInstructionsButton, RedoInstructionsField, RedoRefusal } from '../../../scene/slot/RedoInstructions'
import { CARD_ACTIONS_GAP, cardActionButton } from '../../../scene/slot/slotStyles'
import {
  useRedoEstimate,
  useRedoInstructions,
  type RedoInstructionsState,
} from '../../../scene/slot/useRedoInstructions'
import type { TextCardData } from './cardModel'
import { monoStyle } from './cardStyles'

/** Champ « Consigne » du pied sans options, seul à suivre le graphe pour chiffrer : un lot laisse cent pieds fermés. */
function PendingRedoField({
  nodeId,
  state,
  touch,
  regenerate,
  onEditingChange,
}: {
  nodeId: string
  state: RedoInstructionsState
  touch: boolean
  regenerate: (expectedTokens: number | null) => void
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const estimate = useRedoEstimate(nodeId, sourceOfNode(useGraphStore.getState().nodes, nodeId), state.value ?? '', true)
  return (
    <RedoInstructionsField
      state={state}
      card
      tall={touch}
      submit={() => regenerate(estimate.result?.completion_tokens ?? null)}
      submitLabel="RÉGÉNÉRER"
      costEur={estimate.result?.estimated_cost_eur}
      onEditingChange={onEditingChange}
    />
  )
}

/**
 * Pied d'une carte à valider (board `Carte`, zone 8 ; board `Gestes` 03 avec des options) : Garder,
 * Régénérer (ou Réessayer et Variante), Rejeter, coût réel. Régénérer fait du texte courant
 * l'option 1 et écrit une variante (story 20.11 lot C).
 * « Consigne » ouvre le champ que Régénérer envoie ; fermé, le pied garde sa hauteur.
 */
export function PendingFooter({
  data,
  onEditingChange,
}: {
  data: TextCardData
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const generated = useGeneratedProvenance(data.id)
  const reply = useReplyOptions(data.id)
  const [busy, setBusy] = useState(false)
  const touch = useTouchDensity()
  const buttonStyle = cardActionButton(touch)
  const redo = useRedoInstructions(data.id)

  const perform = async (action: (nodeId: string) => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await action(data.id)
    } catch (error) {
      console.error('Action sur la carte à valider :', error)
    } finally {
      setBusy(false)
    }
  }
  const run = (action: (nodeId: string) => Promise<unknown>) => (event: MouseEvent) => {
    event.stopPropagation()
    void perform(action)
  }

  const footerStyle: CSSProperties = {
    padding: '9px 14px',
    borderTop: `1px solid ${redesignHairline.standard}`,
  }
  if (reply) {
    return (
      <div data-testid="text-card-pending-actions" className="nodrag" style={footerStyle}>
        <OptionsActions nodeId={data.id} reply={reply} variant="card" onEditingChange={onEditingChange} />
      </div>
    )
  }
  return (
    <div
      data-testid="text-card-pending-actions"
      className="nodrag"
      style={{ ...footerStyle, display: 'flex', flexDirection: 'column', gap: 9 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: CARD_ACTIONS_GAP }}>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          onClick={run((nodeId) => useWriteSlotStore.getState().keepOption(nodeId))}
          style={buttonStyle}
        >
          Garder
        </button>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          data-testid="text-card-regenerate"
          onClick={run((nodeId) => useWriteSlotStore.getState().regenerate(nodeId))}
          style={buttonStyle}
        >
          Régénérer
        </button>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          onClick={run((nodeId) => useWriteSlotStore.getState().rejectOption(nodeId))}
          style={buttonStyle}
        >
          Rejeter
        </button>
        <RedoInstructionsButton state={redo} card disabled={busy} style={buttonStyle} />
        {generated && (
          <span
            data-testid="text-card-generated-cost"
            style={{ ...monoStyle, marginLeft: 'auto', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}
          >
            {generatedCostLabel(generated)}
          </span>
        )}
      </div>
      {redo.value !== null && (
        <PendingRedoField
          nodeId={data.id}
          state={redo}
          touch={touch}
          onEditingChange={onEditingChange}
          regenerate={(expectedTokens) =>
            void perform((nodeId) => useWriteSlotStore.getState().regenerate(nodeId, { expectedTokens }))
          }
        />
      )}
      <RedoRefusal state={redo} />
    </div>
  )
}
