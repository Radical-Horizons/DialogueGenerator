/**
 * Renommer une mécanique dans la scène ouverte (story 20.19 lot B, R21).
 *
 * Le document ouvert se renomme dans le store, jamais par le serveur : frappes non enregistrées
 * comprises, en **une** étape d'undo (déclarations de flags comprises, `runAsSingleUndoStep`).
 * Occurrences et valeurs renommées viennent du miroir `utils/mechanicsOccurrences.ts`, sur le
 * document que l'enregistrement enverrait (`buildSavePayload`) ; chaque champ s'écrit par l'action
 * du store qui l'écrit déjà (popover des mécaniques), aucune nouvelle voie d'écriture du graphe.
 */
import type { GraphState } from '../types/graphState'
import { buildSavePayload } from '../slices/persistenceSlice'
import {
  findMechanicOccurrences,
  renameMechanicInDocument,
  type MechanicKind,
  type MechanicOccurrence,
} from '../../utils/mechanicsOccurrences'
import { parseBindingsFromDocument } from '../../utils/dialogueFlagBindings'

type Json = Record<string, unknown>

/** Occurrences de `source` dans la scène ouverte (telle que le prochain enregistrement l'écrirait). */
export function storeMechanicOccurrences(
  state: GraphState,
  kind: MechanicKind,
  source: string,
  target: string | null,
): MechanicOccurrence[] {
  return findMechanicOccurrences(buildSavePayload(state).document, kind, source, target)
}

function at(document: Json, path: string, depth: number): Json | undefined {
  let holder: unknown = document
  for (const segment of path.split('.').slice(0, depth)) {
    if (holder === null || typeof holder !== 'object') return undefined
    holder = Array.isArray(holder) ? holder[Number(segment)] : (holder as Json)[segment]
  }
  return holder !== null && typeof holder === 'object' ? (holder as Json) : undefined
}

const CHOICE_FIELD = {
  trait: 'traitRequirements',
  test: 'test',
  condition: 'visibilityConditions',
  effect: 'choiceEffects',
} as const

/**
 * Renomme `source` en `target` (déjà canonique) dans la scène ouverte, en une étape d'undo.
 *
 * @returns Nombre d'occurrences renommées (0 : rien n'a changé, aucune étape).
 */
export function renameMechanicInStore(
  get: () => GraphState,
  kind: MechanicKind,
  source: string,
  target: string,
): number {
  const document = buildSavePayload(get()).document
  const occurrences = findMechanicOccurrences(document, kind, source, target)
  if (occurrences.length === 0) return 0
  const renamed = renameMechanicInDocument(document, kind, source, target).document

  const done = new Set<string>()
  get().endFieldEditBurst()
  get().runAsSingleUndoStep(() => {
    for (const occurrence of occurrences) {
      const nodeId = occurrence.node_id
      if (occurrence.field === 'declaration') {
        if (done.has('declaration')) continue
        done.add('declaration')
        get().setDialogueFlagBindings(parseBindingsFromDocument(renamed))
        continue
      }
      if (!nodeId) continue
      const node = at(renamed, occurrence.path, 2)
      if (!node) continue
      if (occurrence.choice_key !== null) {
        const field = CHOICE_FIELD[occurrence.field as keyof typeof CHOICE_FIELD]
        const key = `${nodeId}|${occurrence.choice_key}|${field}`
        if (!field || done.has(key)) continue
        done.add(key)
        const choice = at(renamed, occurrence.path, 4)
        if (choice) get().updateChoiceMechanics(nodeId, occurrence.choice_key, field, choice[field])
        continue
      }
      const key = `${nodeId}|${occurrence.field}`
      if (done.has(key)) continue
      done.add(key)
      if (occurrence.field === 'condition') {
        get().updateNodeMechanics(nodeId, 'visibilityConditions', node.visibilityConditions)
      } else if (occurrence.field === 'pose') {
        get().updateNodeMechanics(nodeId, 'consequences', (node.consequences as Json | undefined)?.flag)
      } else if (occurrence.field === 'test') {
        const graphNode = get().nodes.find((candidate) => candidate.id === nodeId)
        if (graphNode) get().updateNode(nodeId, { data: { ...graphNode.data, test: node.test } })
      }
    }
  })
  get().endFieldEditBurst()
  return occurrences.length
}
