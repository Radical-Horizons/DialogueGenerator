/**
 * Vue Script (story 20.6, lot A) : couleur du locuteur, libellés et geste « Écrire » qui crée
 * la réplique vide reliée en une seule étape d'annulation.
 */
import type { CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { speakerKey } from '../../../utils/sceneDramatis'
import {
  choiceIsEmpty,
  choiceIsTested,
  outcomeHandle,
  OPENING_NODE_ID,
  type ScriptChoice,
  type ScriptOutcome,
} from '../../../utils/scriptPath'
import { isIntendedEnd, isOpenTarget } from '../../../utils/graphChoiceLabels'
import type { SceneRef } from '../../../utils/sceneSheet'
import { redesignFont, redesignSpeaker, redesignText } from '../../../theme/redesignTokens'

/** 1er PNJ de la fiche, 2e PNJ ; tout autre locuteur prend la couleur des étiquettes. */
export function speakerColor(speaker: string | undefined, npcs: readonly SceneRef[]): string {
  const key = speakerKey(speaker)
  if (key && npcs[0] && speakerKey(npcs[0].name) === key) return redesignSpeaker.first
  if (key && npcs[1] && speakerKey(npcs[1].name) === key) return redesignSpeaker.second
  return redesignText.label
}

/**
 * Scène à deux PNJ (board `Etats` 07, story 20.10) : le locuteur de la suite écrite d'une réponse
 * quand ce n'est pas celui du bloc ; `null` sinon (suite à écrire, test, fin voulue, même locuteur).
 */
export function choiceNextSpeaker(
  choice: ScriptChoice,
  blockSpeaker: string | undefined,
  speakerOf: (nodeId: string) => unknown,
): string | null {
  if (choiceIsEmpty(choice) || isIntendedEnd(choice) || choiceIsTested(choice)) return null
  if (isOpenTarget(choice.targetNode)) return null
  // Données brutes du document : `readNodes` ne vérifie que l'id.
  const raw = speakerOf(choice.targetNode as string)
  const next = typeof raw === 'string' ? raw.trim() : ''
  if (!next || speakerKey(next) === speakerKey(blockSpeaker)) return null
  return next
}

/** « → GRISH T’VOK » : remplace « SUITE ÉCRITE ». */
export function nextSpeakerLabel(name: string): string {
  return `→ ${name.toLocaleUpperCase('fr-FR')}`
}

/** « de Grish T’vok », « d’Uresaïr ». */
export function ofSpeaker(name: string): string {
  return /^[aàâæeéèêëiîïoôœuûüyh]/i.test(name) ? `d’${name}` : `de ${name}`
}

export function writeLabel(speaker: string): string {
  return speaker ? `Écrire la réplique ${ofSpeaker(speaker)}…` : 'Écrire la réplique…'
}

export const monoText = (size = 10, spacing = '0.06em'): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: `${size}px`,
  letterSpacing: spacing,
})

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

/** « + Réponse » du bloc : 30 px, aligné sur le texte des réponses (10 + 28 + 9 px). */
export const scriptAddChoiceButtonStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  height: 30,
  padding: '0 12px 0 47px',
  border: 'none',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  fontSize: '13px',
  color: redesignText.secondary,
  cursor: 'pointer',
}
