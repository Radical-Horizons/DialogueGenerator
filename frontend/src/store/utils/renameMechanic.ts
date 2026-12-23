/**
 * Renommer une mécanique dans la scène ouverte (story 20.19 lot B, R21).
 *
 * Le document ouvert se renomme dans le store, jamais par le serveur : frappes non enregistrées
 * comprises, en **une** étape d'undo (déclarations de flags comprises, `runAsSingleUndoStep`).
 * Occurrences et valeurs renommées viennent du miroir `utils/mechanicsOccurrences.ts`, sur le
 * document que l'enregistrement enverrait (`buildSavePayload`) ; chaque champ s'écrit par l'action
 * du store qui écrit les mécaniques (`updateChoiceMechanics`, `updateNodeMechanics`, test de la
 * réplique compris), aucune nouvelle voie d'écriture du graphe. Les options masquées des répliques
 * générées suivent (`renameMechanicInOptions`), annulation comprise.
 */
import type { GraphState } from '../types/graphState'
import { buildSavePayload } from '../slices/persistenceSlice'
import { renameMechanicInOptions } from '../writeSlotStore'
import {
  findMechanicOccurrences,
  renameMechanicInDocument,
  type MechanicKind,
  type MechanicOccurrence,
} from '../../utils/mechanicsOccurrences'
import { parseBindingsFromDocument } from '../../utils/dialogueFlagBindings'
import { choiceKeyOf } from '../../utils/stableChoiceId'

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
 * La réponse se retrouve par son index dans le store (`choiceKeyOf`) : la clé du document
 * enregistré (`choice_<nœud>_<i>` pour une réponse sans `choiceId`) n'est pas celle du store.
 *
 * @returns Nombre d'occurrences renommées : seules comptent celles dont l'écriture a pris (0 : rien
 * n'a changé).
 */
export function renameMechanicInStore(
  get: () => GraphState,
  kind: MechanicKind,
  source: string,
  target: string,
): number {
  const document = buildSavePayload(get()).document
  const occurrences = findMechanicOccurrences(document, kind, source, target)
  if (occurrences.length === 0) {
    renameMechanicInOptions(kind, source, target, null)
    return 0
  }
  const renamed = renameMechanicInDocument(document, kind, source, target).document

  const written = new Map<string, boolean>()
  const keyOf = (occurrence: MechanicOccurrence): string =>
    occurrence.field === 'declaration'
      ? 'declaration'
      : `${occurrence.node_id}|${occurrence.choice_index ?? ''}|${occurrence.field}`

  const write = (occurrence: MechanicOccurrence): boolean => {
    if (occurrence.field === 'declaration') {
      get().setDialogueFlagBindings(parseBindingsFromDocument(renamed))
      return true
    }
    const nodeId = occurrence.node_id
    const node = nodeId ? at(renamed, occurrence.path, 2) : undefined
    const storeNode = nodeId ? get().nodes.find((candidate) => candidate.id === nodeId) : undefined
    if (!nodeId || !node || !storeNode) return false
    if (occurrence.choice_index !== null) {
      const field = CHOICE_FIELD[occurrence.field as keyof typeof CHOICE_FIELD]
      const storeChoices = (storeNode.data as { choices?: unknown[] }).choices ?? []
      const choice = at(renamed, occurrence.path, 4)
      if (!field || !choice || occurrence.choice_index >= storeChoices.length) return false
      const choiceKey = choiceKeyOf(storeChoices[occurrence.choice_index], occurrence.choice_index)
      return get().updateChoiceMechanics(nodeId, choiceKey, field, choice[field])
    }
    if (occurrence.field === 'condition') {
      return get().updateNodeMechanics(nodeId, 'visibilityConditions', node.visibilityConditions)
    }
    if (occurrence.field === 'pose') {
      return get().updateNodeMechanics(nodeId, 'consequences', (node.consequences as Json | undefined)?.flag)
    }
    if (occurrence.field === 'test') return get().updateNodeMechanics(nodeId, 'test', node.test)
    return false
  }

  get().endFieldEditBurst()
  const stepBefore = get().undoStack.at(-1)
  get().runAsSingleUndoStep(() => {
    for (const occurrence of occurrences) {
      const key = keyOf(occurrence)
      if (!written.has(key)) written.set(key, write(occurrence))
    }
  })
  get().endFieldEditBurst()
  const step = get().undoStack.at(-1)
  renameMechanicInOptions(kind, source, target, step && step !== stepBefore ? step : null)
  return occurrences.filter((occurrence) => written.get(keyOf(occurrence)) === true).length
}
