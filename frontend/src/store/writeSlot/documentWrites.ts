/**
 * Écrire une réplique dans le document : la créer vide (ou avec un contenu reçu) et la relier, en
 * une seule étape d'annulation. Partagé par le Script, les cartes et la pose d'une génération.
 */
import { useGraphStore } from '../graphStore'
import { OPENING_NODE_ID, outcomeHandle, type ScriptOutcome } from '../../utils/scriptPath'
import { parseTestNodeId } from '../../utils/testNodeSync'

export interface WriteTarget {
  parentNodeId: string
  /** `null` : suite directe (`nextNode`) d'une réplique sans réponses. */
  choiceIndex: number | null
  outcome: ScriptOutcome | null
  speaker: string
}

const NEW_NODE_OFFSET_Y = 320

function testBarIdFor(parentNodeId: string, choiceIndex: number): string | null {
  const nodes = useGraphStore.getState().nodes
  const bar = nodes.find((node) => {
    if (node.type !== 'testNode') return false
    const parsed = parseTestNodeId(node.id, nodes)
    return parsed?.dialogueNodeId === parentNodeId && parsed.choiceIndex === choiceIndex
  })
  return bar?.id ?? null
}

/**
 * Crée la réplique vide au bout du chemin et la relie (réponse, issue depuis la barre de test,
 * ou suite directe) : un seul CTRL+Z la retire. Renvoie l'id créé, ou `null` sans barre de test
 * pour porter l'issue (rien n'est créé).
 */
export function writeContinuation(
  target: WriteTarget,
  options: {
    /** Place de la carte ; absente : sous le parent. */
    position?: { x: number; y: number }
    /** Contenu de départ (« Garder ce qui est écrit » d'une génération), selon l'id créé. */
    data?: (nodeId: string) => Record<string, unknown>
  } = {},
): string | null {
  const store = useGraphStore.getState()
  const testBarId =
    target.choiceIndex !== null && target.outcome !== null ? testBarIdFor(target.parentNodeId, target.choiceIndex) : null
  if (target.choiceIndex !== null && target.outcome !== null && !testBarId) return null
  const parent = store.nodes.find((node) => node.id === target.parentNodeId)
  const base = parent?.position ?? { x: 0, y: 0 }
  const node = store.createEmptyNode(options.position ?? { x: base.x, y: base.y + NEW_NODE_OFFSET_Y })
  node.data = { ...node.data, speaker: target.speaker, ...options.data?.(node.id) }
  store.runAsSingleUndoStep(() => {
    useGraphStore.getState().addNode(node)
    const { connectNodes } = useGraphStore.getState()
    if (target.choiceIndex === null) {
      connectNodes(target.parentNodeId, node.id, undefined, 'nextNode')
    } else if (target.outcome === null) {
      connectNodes(target.parentNodeId, node.id, target.choiceIndex, 'choice')
    } else {
      const handle = outcomeHandle(target.outcome)
      connectNodes(testBarId as string, node.id, undefined, `test-${handle}`, handle)
    }
  })
  return node.id
}

/**
 * Réplique d'ouverture d'une scène vide, au nom du 1er PNJ ; `data` : contenu reçu d'une
 * génération (story 20.11 lot C). Une seule étape d'undo.
 */
export function writeOpening(speaker: string, data: Record<string, unknown> = {}): string {
  useGraphStore.getState().runAsSingleUndoStep(() => {
    const store = useGraphStore.getState()
    store.ensureSceneStored()
    useGraphStore.getState().addNode({
      id: OPENING_NODE_ID,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: OPENING_NODE_ID, speaker, line: '', choices: [], ...data },
    })
  })
  return OPENING_NODE_ID
}
