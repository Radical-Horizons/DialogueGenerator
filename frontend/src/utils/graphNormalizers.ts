/**
 * Fonctions de normalisation pures pour le graphe de dialogues.
 * Extraites de graphStore.ts pour être testables indépendamment.
 */
import type { Node, Edge } from 'reactflow'
import type { Choice } from '../schemas/nodeEditorSchema'
import {
  repositionTestNodesUnderDialogue,
  syncTestNodeFromChoice,
  type StoredNodePositions,
} from './testNodeSync'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'

export const VALID_NODE_TYPES = ['dialogueNode', 'testNode', 'endNode'] as const

/**
 * Garantit qu'un nœud a un type valide et une position numérique.
 */
export function ensureValidNode(
  node: { id: string; type: string; position: { x: number; y: number }; data: unknown }
): Node {
  const x = typeof node.position?.x === 'number' ? node.position.x : 0
  const y = typeof node.position?.y === 'number' ? node.position.y : 0
  const type = VALID_NODE_TYPES.includes(node.type as (typeof VALID_NODE_TYPES)[number])
    ? node.type
    : 'dialogueNode'
  return {
    id: node.id,
    type,
    position: { x, y },
    data: node.data ?? {},
  }
}

/**
 * Normalise les edges chargés depuis l'API (loadGraph) ou un cache legacy :
 * sourceHandle "choice-N" → "choice:__idx_N" pour correspondre aux handles du DialogueNode (ADR-008).
 */
export function normalizeChoiceHandleInEdges(edges: Edge[], nodes: Node[]): Edge[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n]))
  return edges.map((edge) => {
    const sh = edge.sourceHandle
    if (!sh || !sh.startsWith('choice-')) {
      return edge
    }
    const idx = parseInt(sh.replace('choice-', ''), 10)
    if (Number.isNaN(idx)) {
      return edge
    }
    const sourceNode = nodesById.get(edge.source)
    const choices = (sourceNode?.data as { choices?: unknown[] })?.choices ?? []
    const choice = choices[idx] as (Choice & { choiceId?: string }) | undefined
    const stableId = choice?.choiceId ?? `__idx_${idx}`
    const newSourceHandle = `choice:${stableId}`
    return {
      ...edge,
      sourceHandle: newSourceHandle,
      data: {
        ...(edge.data as object),
        choiceId: stableId,
        choiceIndex: idx,
      },
    }
  })
}

/** Premier élément de chaque id, comme le rendrait `find`. */
function firstById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const byId = new Map<string, T>()
  for (const item of items) {
    if (!byId.has(item.id)) byId.set(item.id, item)
  }
  return byId
}

interface EdgeIndex {
  byId: Map<string, Edge>
  /** Liens partant d'une barre de test ou y arrivant, dans l'ordre du graphe. */
  byBar: Map<string, Edge[]>
}

function indexEdges(edges: Edge[]): EdgeIndex {
  const byBar = new Map<string, Edge[]>()
  for (const edge of edges) {
    for (const end of new Set([edge.source, edge.target])) {
      if (!end.startsWith('test-node-')) continue
      const known = byBar.get(end)
      if (known) known.push(edge)
      else byBar.set(end, [edge])
    }
  }
  return { byId: firstById(edges), byBar }
}

function hasDuplicateChoiceIds(choices: Choice[]): boolean {
  const ids = choices.map((choice, index) => choice.choiceId ?? `__idx_${index}`)
  return new Set(ids).size !== ids.length
}

/**
 * Barre de test déjà à jour, établie avec ses seuls liens ; `null` s'il faut la synchroniser sur
 * tout le graphe (barre ou lien absent, périmé ou en double).
 */
function testBarInSync(
  node: Node,
  choices: Choice[],
  choiceIndex: number,
  bar: Node | null,
  nodesById: Map<string, Node>,
  edges: EdgeIndex,
): Node | null {
  const choice = choices[choiceIndex]
  const barEdges = edges.byBar.get(`test-node-${node.id}-choice-${choiceIndex}`) ?? []
  const entryId = `e:${node.id}:choice:${choice.choiceId ?? `__idx_${choiceIndex}`}:test`
  const entry = edges.byId.get(entryId)
  if (!entry || !barEdges.includes(entry)) return null
  // Jamais vide : `syncTestNodeFromChoice` ne vérifie plus les cibles sans liste de nœuds.
  const nearby = [node]
  for (const { field } of TEST_RESULT_EDGE_CONFIG) {
    const target = nodesById.get(String(choice[field] ?? ''))
    if (target) nearby.push(target)
  }
  const synced = syncTestNodeFromChoice(
    choice, choiceIndex, node.id, node, bar, barEdges, nearby, choices,
  )
  const unchanged =
    synced.edges.length === barEdges.length &&
    synced.edges.every((edge, index) => edge === barEdges[index])
  return unchanged ? synced.testNode : null
}

/**
 * Normalise les nodes pour garantir la synchronisation TestBar ↔ choix.
 *
 * Règle : Pour chaque DialogueNode avec choix ayant un test,
 * un TestBar doit exister. Si le choix n'a plus de test, le TestBar doit être supprimé.
 *
 * @param layout - Layout persisté. Fourni, il fait foi pour les barres qu'il positionne déjà
 *   (déplacement manuel) ; absent, les barres sont recentrées sous leur parent (après dagre).
 */
export function normalizeTestBars(
  nodes: Node[],
  edges: Edge[],
  layout?: { nodes?: StoredNodePositions } | null,
): { nodes: Node[]; edges: Edge[] } {
  const nodesById = firstById(nodes)
  let currentEdges = [...edges]
  let edgeIndex: EdgeIndex | null = null

  // Phase 1 : Collecter tous les changements nécessaires sans muter la liste pendant le parcours
  const dialogueNodes = nodes.filter((n) => n.type === 'dialogueNode')
  const testNodesToKeep = new Map<string, Node>()
  const nodesToUpdate = new Map<string, Node>()

  dialogueNodes.forEach((node) => {
    const choices = (node.data.choices || []) as Choice[]
    const updatedChoices = [...choices]
    const ambiguousChoices = hasDuplicateChoiceIds(choices)
    let dialogueNodeModified = false

    choices.forEach((choice, choiceIndex) => {
      const testBarId = `test-node-${node.id}-choice-${choiceIndex}`
      const existingTestBar = nodesById.get(testBarId) ?? null
      if (!choice.test && !existingTestBar) return

      edgeIndex ??= indexEdges(currentEdges)
      const inSync =
        choice.test && !ambiguousChoices
          ? testBarInSync(node, choices, choiceIndex, existingTestBar, nodesById, edgeIndex)
          : null
      if (inSync) {
        testNodesToKeep.set(testBarId, inSync)
      } else {
        const syncResult = syncTestNodeFromChoice(
          choice,
          choiceIndex,
          node.id,
          node,
          existingTestBar,
          currentEdges,
          nodes,
          choices
        )
        if (syncResult.testNode) {
          testNodesToKeep.set(testBarId, syncResult.testNode)
        }
        currentEdges = syncResult.edges
        edgeIndex = null
      }

      // Story 16.4 : Si choice.test est présent, targetNode doit être undefined (porté par les edges de test)
      if (choice.test && choice.targetNode) {
        updatedChoices[choiceIndex] = { ...choice, targetNode: undefined }
        dialogueNodeModified = true
      }
    })

    repositionTestNodesUnderDialogue(node, choices, testNodesToKeep, layout?.nodes)

    if (dialogueNodeModified) {
      nodesToUpdate.set(node.id, {
        ...node,
        data: { ...node.data, choices: updatedChoices },
      })
    }
  })

  // Phase 2 : Construire la liste finale
  // Garder uniquement les nodes originaux qui ne sont pas des testNodes (ils seront rajoutés s'ils sont dans testNodesToKeep)
  const nonTestNodes = nodes.filter((n) => n.type !== 'testNode')
  
  const finalNodes = nonTestNodes.map((n) => nodesToUpdate.get(n.id) || n)
  
  // Ajouter les testNodes nécessaires
  testNodesToKeep.forEach((testNode) => {
    finalNodes.push(testNode)
  })

  return { nodes: finalNodes, edges: currentEdges }
}

/**
 * `normalizeTestBars` après un calcul de disposition : les barres gardent la place que
 * dagre leur a donnée dans la rangée de leurs frères. Recollées sous le parent, elles
 * barraient le départ des autres choix du même nœud.
 */
export function normalizeTestBarsAfterLayout(
  nodes: Node[],
  edges: Edge[],
): { nodes: Node[]; edges: Edge[] } {
  const positions: StoredNodePositions = {}
  for (const node of nodes) {
    positions[node.id] = { x: node.position.x, y: node.position.y }
  }
  return normalizeTestBars(nodes, edges, { nodes: positions })
}

/** Compare deux versions semver simples ``major.minor.patch`` (suffixe ignoré). */
function semverTuple(version: string): [number, number, number] | null {
  const trimmed = version.trim()
  const core = trimmed.split(/[-+]/, 1)[0] ?? trimmed
  const parts = core.split('.').map((p) => parseInt(p.replace(/\D/g, ''), 10))
  if (parts.some((n) => Number.isNaN(n))) return null
  const major = parts[0] ?? 0
  const minor = parts[1] ?? 0
  const patch = parts[2] ?? 0
  return [major, minor, patch]
}

function isSchemaVersionAtLeast(documentVersion: string, target: [number, number, number]): boolean {
  const v = documentVersion.trim()
  if (v === '1.1') return target[0] === 1 && target[1] === 1
  const t = semverTuple(v)
  if (!t) return false
  for (let i = 0; i < 3; i++) {
    if (t[i] > target[i]) return true
    if (t[i] < target[i]) return false
  }
  return true
}

/**
 * Détecte les documents v1.1.x non migrés (choices sans choiceId).
 * Ces documents sont explicitement refusés par l'API documents en mode draft.
 */
export function documentRequiresChoiceIdMigration(document: Record<string, unknown>): boolean {
  const schemaVersionValue = document.schemaVersion
  const schemaVersion =
    typeof schemaVersionValue === 'string' ? schemaVersionValue.trim() : ''
  if (!isSchemaVersionAtLeast(schemaVersion, [1, 1, 0])) {
    return false
  }
  const nodesValue = document.nodes
  if (!Array.isArray(nodesValue)) return false
  for (const node of nodesValue) {
    if (typeof node !== 'object' || node === null) continue
    const choicesValue = (node as { choices?: unknown }).choices
    if (!Array.isArray(choicesValue)) continue
    for (const choice of choicesValue) {
      if (typeof choice !== 'object' || choice === null) return true
      const choiceId = (choice as { choiceId?: unknown }).choiceId
      if (typeof choiceId !== 'string' || choiceId.trim() === '') {
        return true
      }
    }
  }
  return false
}
