/**
 * Emplacements à écrire d'une carte, dans le Graphe (story 20.11 lot B, board `Graphe`) : cartes
 * pointillées de 300 px posées à droite de la carte, celle qu'« À ÉCRIRE » a ouverte et toute
 * génération en cours ou finie qui part de cette carte (lancée ici ou depuis le Script).
 * Hors du nœud pour React Flow (`nodrag nowheel nopan`, touches arrêtées) : on y tape sans glisser
 * la carte, zoomer ni la supprimer.
 */
import type { KeyboardEvent } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  slotChildPosition,
  toWriteTarget,
  useWriteSlotStore,
  writeSlotKey,
  type WriteSlotTarget,
} from '../../../store/writeSlotStore'
import { TEXT_CARD_WIDTH } from '../../../utils/textCardLayout'
import { redesignText } from '../../../theme/redesignTokens'
import { enterCreatedTextCard } from '../../graph/enterTextCard'
import { writeContinuation } from '../script/scriptModel'
import { WriteSlot } from './WriteSlot'
import { cardSlotLabel } from './slotModel'

/** Écart entre la carte et l'emplacement, dans le repère du graphe. */
export const CARD_SLOT_GAP_PX = 34

/** Clés des emplacements de cette carte, en une chaîne : stable tant qu'aucun n'apparaît ni ne part. */
function useCardSlotKeys(nodeId: string): string {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  return useWriteSlotStore((state) => {
    if (!dialogueId) return ''
    const keys = Object.values(state.generations)
      .filter((generation) => generation.dialogueId === dialogueId && generation.target.parentNodeId === nodeId)
      .map((generation) => writeSlotKey(dialogueId, generation.target))
    const open = state.graphSlot
    if (open && open.dialogueId === dialogueId && open.target.parentNodeId === nodeId) {
      const key = writeSlotKey(dialogueId, open.target)
      if (!keys.includes(key)) keys.push(key)
    }
    return keys.join('\n')
  })
}

function targetOf(key: string): WriteSlotTarget | null {
  const state = useWriteSlotStore.getState()
  const generation = state.generations[key]
  if (generation) return generation.target
  const open = state.graphSlot
  return open && writeSlotKey(open.dialogueId, open.target) === key ? open.target : null
}

export function CardWriteSlots({
  nodeId,
  speakerColor,
  readOnly,
  onClose,
}: {
  nodeId: string
  speakerColor: string
  readOnly: boolean
  /** ÉCHAP au repos : l'emplacement se ferme, le focus revient à la carte. */
  onClose: () => void
}) {
  const keys = useCardSlotKeys(nodeId)
  if (!keys) return null
  const targets = keys
    .split('\n')
    .map((key) => ({ key, target: targetOf(key) }))
    .filter((entry): entry is { key: string; target: WriteSlotTarget } => entry.target !== null)
  if (targets.length === 0) return null

  const stopKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    // Ni sélection (ENTRÉE, ESPACE), ni déplacement (flèches), ni suppression de la carte.
    event.stopPropagation()
  }

  return (
    <div
      data-testid="card-write-slots"
      data-export-exclude=""
      className="nodrag nowheel nopan"
      onKeyDown={stopKeys}
      onDoubleClick={(event) => event.stopPropagation()}
      style={{
        position: 'absolute',
        top: 0,
        left: TEXT_CARD_WIDTH + CARD_SLOT_GAP_PX,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        zIndex: 1,
        color: redesignText.body,
      }}
    >
      {targets.map(({ key, target }) => (
        <WriteSlot
          key={key}
          variant="card"
          target={target}
          label="Suite à écrire"
          linkText={cardSlotLabel(target)}
          sideLabel={cardSlotLabel(target)}
          speakerColor={speakerColor}
          readOnly={readOnly}
          autoFocus
          onClose={() => {
            useWriteSlotStore.getState().closeGraphSlot()
            onClose()
          }}
          onWrite={() => {
            const id = writeContinuation(toWriteTarget(target), { position: slotChildPosition(target) })
            if (!id) return
            useWriteSlotStore.getState().closeGraphSlot()
            enterCreatedTextCard(id)
          }}
        />
      ))}
    </div>
  )
}
