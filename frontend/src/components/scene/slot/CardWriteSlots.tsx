/**
 * Emplacements à écrire d'une carte, dans le Graphe (story 20.11 lot B, board `Graphe`) : cartes
 * pointillées de 300 px posées à droite de la carte, celle qu'« À ÉCRIRE » a ouverte et toute
 * génération en cours ou finie qui part de cette carte (lancée ici ou depuis le Script). « 4 ISSUES »
 * ouvre l'emplacement de groupe de la réponse testée (lot D) : consigne commune, pas de frappe, un
 * job par issue vide, chaque issue arrivant dans son propre emplacement.
 * Hors du nœud pour React Flow (`nodrag nowheel nopan`, touches de la carte arrêtées) : on y tape sans glisser
 * la carte, zoomer ni la supprimer.
 */
import type { KeyboardEvent } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { writeSlotKey, type WriteSlotTarget } from '../../../store/writeSlot/model'
import { isGroupTarget, slotChildPosition, toWriteTarget } from '../../../store/writeSlot/targets'
import { redesignText } from '../../../theme/redesignTokens'
import { enterTextCard } from '../../graph/enterTextCard'
import { writeContinuation } from '../../../store/writeSlot/documentWrites'
import { WriteSlot } from './WriteSlot'
import { TEXT_CARD_WIDTH, textCardWidth } from '../../../utils/textCardLayout'
import { cardSlotLabel, cardSlotOffset } from './slotModel'

/** Touches qu'agiraient React Flow ou la carte (sélection, déplacement, suppression). */
const CARD_KEYS = new Set(['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Delete', 'Backspace'])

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
  const parentX = useGraphStore((state) => state.nodes.find((node) => node.id === nodeId)?.position.x)
  const parentY = useGraphStore((state) => state.nodes.find((node) => node.id === nodeId)?.position.y)
  const parentWidth = useGraphStore((state) => {
    const node = state.nodes.find((candidate) => candidate.id === nodeId)
    return node ? textCardWidth(node) : TEXT_CARD_WIDTH
  })
  if (!keys) return null
  const targets = keys
    .split('\n')
    .map((key) => ({ key, target: targetOf(key) }))
    .filter((entry): entry is { key: string; target: WriteSlotTarget } => entry.target !== null)
  if (targets.length === 0) return null

  const stopKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    // CTRL+MAJ+↵ ouvre le tiroir Lot : il passe.
    if (CARD_KEYS.has(event.key) && !(event.ctrlKey && event.shiftKey)) event.stopPropagation()
  }
  const offset = cardSlotOffset(
    parentX === undefined || parentY === undefined ? null : { x: parentX, y: parentY },
    targets.map((entry) => entry.target),
    parentWidth,
  )

  return (
    <div
      data-testid="card-write-slots"
      data-export-exclude=""
      className="nodrag nowheel nopan"
      onKeyDown={stopKeys}
      onDoubleClick={(event) => event.stopPropagation()}
      style={{
        position: 'absolute',
        top: offset.top,
        left: offset.left,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        zIndex: 1,
        color: redesignText.body,
      }}
    >
      {targets.map(({ key, target }) => {
        const group = isGroupTarget(useGraphStore.getState().nodes, target)
        return (
        <WriteSlot
          key={key}
          variant="card"
          target={target}
          group={group}
          label={group ? 'Issues à écrire' : 'Suite à écrire'}
          linkText={cardSlotLabel(target, group)}
          sideLabel={cardSlotLabel(target, group)}
          speakerColor={speakerColor}
          readOnly={readOnly}
          autoFocus
          onClose={() => {
            useWriteSlotStore.getState().closeGraphSlot()
            onClose()
          }}
          onWrite={() => {
            if (group) return
            const id = writeContinuation(toWriteTarget(target), { position: slotChildPosition(useGraphStore.getState(), target) })
            if (!id) return
            useWriteSlotStore.getState().closeGraphSlot()
            enterTextCard(id, true)
          }}
        />
        )
      })}
    </div>
  )
}
