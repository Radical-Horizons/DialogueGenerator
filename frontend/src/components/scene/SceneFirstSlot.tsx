/**
 * Premier emplacement à écrire d'une scène sans réplique, vue Graphe (board `Fiche`). Même corps que
 * le Script (`WriteSlot` en ouverture, story 20.11 lot C) : « taper » crée la réplique d'ouverture
 * vide et l'amène en vue, où son champ sert la demande d'édition (story 18.5b) ; « Générer la
 * première réplique » (CTRL+↵) l'écrit par le job d'ouverture, nourri par la fiche.
 */
import { useSceneSheet } from '../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { isDialogueGraphNode } from '../../utils/sceneDramatis'
import { redesignSpacing, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { writeOpening } from '../../store/writeSlot/documentWrites'
import { WriteSlot } from './slot/WriteSlot'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'

/** « d’Uresaïr », « de Vethraak », « du PJ » quand il n'est pas précisé. */
function ofPlayer(name: string | undefined): string {
  if (!name) return 'du PJ'
  return /^[aàâeéèêiîoôuûh]/i.test(name) ? `d’${name}` : `de ${name}`
}

export function SceneFirstSlot() {
  const documentId = useGraphStore((state) => state.documentId)
  const isLoading = useGraphStore((state) => state.isLoading)
  const empty = useGraphStore((state) => !state.nodes.some(isDialogueGraphNode))
  if (!documentId || isLoading || !empty) return null
  return <SceneFirstSlotCard />
}

function SceneFirstSlotCard() {
  const { sheet } = useSceneSheet()
  const phone = useScenePhone()
  // Au téléphone, le graphe se lit (story 20.18 lot A) : sa carte d'ouverture n'y servirait aucune
  // demande d'édition ; l'ouverture s'écrit dans le Script.
  const readOnly = useSceneReadOnly() || phone
  const npc = sheet.npcs[0]?.name ?? ''

  const write = () => {
    const id = writeOpening(npc)
    useWriteSlotStore.getState().forgetReply(id)
    useGraphViewStore.getState().requestNodeEdit(id)
    useGraphStore.getState().setSelectedNode(id)
    useGraphViewStore.getState().focusNode(id)
  }

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 5,
        overflowY: 'auto',
        padding: `${redesignSpacing.xl}px ${redesignSpacing.lg}px`,
        background: redesignSurface.canvas,
      }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <WriteSlot
          variant="script"
          opening
          target={{ parentNodeId: '', choiceIndex: null, outcome: null, speaker: npc }}
          label="Première réplique à écrire"
          linkText="PREMIÈRE RÉPLIQUE — À ÉCRIRE"
          sideLabel="OUVERTURE"
          speakerColor={redesignText.secondary}
          readOnly={readOnly}
          onWrite={write}
        />
        <p
          style={{
            margin: '20px 0 0',
            padding: '0 20px',
            fontSize: '13px',
            lineHeight: 1.55,
            color: redesignText.muted,
          }}
        >
          Les répliques s’afficheront ici, chacune suivie des réponses {ofPlayer(sheet.pc?.name)}.
        </p>
      </div>
    </div>
  )
}
