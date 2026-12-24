/**
 * Stories 20.2 et 20.7 : mode des cartes de la scène, palier, dispositions gauche → droite et
 * haut → bas (ordre d'avant), positions des cartes séparées de celles du graphe historique.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Edge, Node } from 'reactflow'
import fixture from '../../../e2e/fixtures/perf-graph-500.json'
import * as documentsAPI from '../api/documents'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { documentToGraph, graphToDocument, type UnityDocument } from '../utils/documentToGraph'
import { toPersistedLayout, toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { GRAPH_PARENT_TO_CHILD_CLEARANCE_Y } from '../utils/graphNodeLayout'
import { mockViewportWidth } from '../test/mockViewportWidth'
import {
  ADD_CHOICE_ROW_PX,
  calculateTextCardLayout,
  relayoutTextCards,
  estimateTextCardHeight,
  firstSentence,
  READ_CHOICE_ROW_PX,
  READ_LINE_PX,
  readTierLineCount,
  SITUATE_LINE_PX,
  SITUATE_TITLE_ROW_PX,
  situateTierLineCount,
  TEXT_CARD_PENDING_FOOTER_PX,
  OUTCOME_COLUMN_PX,
  TEXT_CARD_WIDTH,
  textCardChildPosition,
  textCardNodeSize,
  textCardWidth,
  textCardsDirection,
  toTextCardEdges,
} from '../utils/textCardLayout'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))

vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

const document = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'PNJ',
      line: 'Bonjour',
      choices: [
        {
          choiceId: 'c0',
          text: 'Tester',
          test: 'Raison+Artisanat:12',
          testFailureNode: 'node-a',
          testSuccessNode: 'node-b',
        },
        { choiceId: 'c1', text: 'Partir', targetNode: 'node-c' },
      ],
    },
    { id: 'node-a', speaker: 'PNJ', line: 'Raté', nextNode: 'END' },
    { id: 'node-b', speaker: 'PNJ', line: 'Réussi', nextNode: 'END' },
    { id: 'node-c', speaker: 'PNJ', line: 'Adieu', nextNode: 'END' },
  ],
}

const topToBottom = {
  START: { x: 0, y: 0 },
  'node-a': { x: -300, y: 400 },
  'node-b': { x: 0, y: 400 },
  'node-c': { x: 300, y: 400 },
}

const positionsOf = (nodes: Node[]) =>
  Object.fromEntries(nodes.filter((n) => n.type === 'dialogueNode').map((n) => [n.id, n.position]))

function serve(layout: Record<string, unknown>) {
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document,
    schemaVersion: '1.1.0',
    revision: 1,
  })
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout, revision: 1 })
}

const open = () => useGraphStore.getState().loadDialogueByDocumentId('doc')

describe('cartes de texte — stores', () => {
  beforeEach(() => localStorage.clear())

  it('mode des cartes éteint par défaut et jamais rangé dans localStorage', async () => {
    vi.resetModules()
    const fresh = await import('../store/uiLayoutStore')
    expect(fresh.useUiLayoutStore.getState().textCards).toBe(false)
    fresh.useUiLayoutStore.getState().setTextCards(true)
    expect(fresh.useUiLayoutStore.getState().textCards).toBe(true)
    expect(Object.keys(localStorage)).toEqual([])
    vi.resetModules()
    const reloaded = await import('../store/uiLayoutStore')
    expect(reloaded.useUiLayoutStore.getState().textCards).toBe(false)
  })

  it('porte le palier courant', () => {
    useGraphViewStore.getState().setZoomTier('situate')
    expect(useGraphViewStore.getState().zoomTier).toBe('situate')
    useGraphViewStore.getState().setZoomTier('write')
  })
})

describe('cartes de texte — layout', () => {
  it('range les positions LR sous leur propre clé et rend les positions TB intactes', () => {
    const persisted = { nodes: topToBottom, intentionalCycleIds: ['a'] }
    const working = toTextCardsWorkingLayout(persisted)
    expect(working.nodes).toEqual({})

    const moved = { ...working, nodes: { START: { x: 9, y: 9 } } }
    expect(toPersistedLayout(moved)).toEqual({
      nodes: topToBottom,
      nodesLR: { START: { x: 9, y: 9 } },
      intentionalCycleIds: ['a'],
    })
    expect(toPersistedLayout(persisted)).toBe(persisted)
  })

  it('liens sans étiquette, réponse testée vers sa barre de test, document intact', () => {
    const { nodes, edges } = documentToGraph(document, undefined)
    const before = graphToDocument(nodes, edges)
    const labelled = edges.map((e) => ({ ...e, label: 'Tester' }))
    const projected = toTextCardEdges(labelled)

    expect(projected.map((e) => [e.source, e.sourceHandle, e.target])).toEqual(
      edges.map((e) => [e.source, e.sourceHandle, e.target])
    )
    expect(projected).toContainEqual(
      expect.objectContaining({ source: 'START', sourceHandle: 'choice:c0', target: 'test-node-START-choice-0' })
    )
    expect(projected.every((e) => e.label === undefined)).toBe(true)
    expect(graphToDocument(nodes, edges)).toEqual(before)
  })

  it('une carte générée se pose à droite de son parent (LR), rangée selon sa réponse, sans chevauchement', () => {
    const parent: Node = { id: 'p', type: 'dialogueNode', position: { x: 100, y: 200 }, data: { line: 'Oui.' } }
    const heights = [120, 520, 90]
    const at = (siblingIndex: number) =>
      textCardChildPosition({ parent, siblingIndex, siblingHeights: heights, spacingMode: 'normal' })
    const [first, tall, last] = [at(0), at(1), at(2)]
    expect(first.x).toBeGreaterThan(parent.position.x + TEXT_CARD_WIDTH)
    expect(new Set([first.x, tall.x, last.x]).size).toBe(1)
    expect(first.y).toBeLessThan(parent.position.y)
    // Carte de 520 px : la suivante commence sous elle, plus un écart.
    expect(tall.y).toBeGreaterThan(first.y + heights[0])
    expect(last.y).toBeGreaterThan(tall.y + heights[1])
    const only = textCardChildPosition({ parent, siblingIndex: 0, siblingHeights: [estimateTextCardHeight(parent)], spacingMode: 'normal' })
    expect(only.y).toBe(parent.position.y)
  })

  // Story 18.11 : la hauteur mesurée au DOM suit le palier (et la frappe) ; elle ne place rien.
  it('hauteur mesurée ≠ estimation : relayout et placement d’enfant ne lisent que l’estimation', () => {
    const graph = documentToGraph(document, undefined)
    const measuredTall = (nodes: Node[]) =>
      nodes.map((n) => ({ ...n, height: 1500, measured: { width: 360, height: 1500 } }) as Node)
    const positions = (nodes: Node[]) => Object.fromEntries(nodes.map((n) => [n.id, n.position]))
    expect(positions(relayoutTextCards(measuredTall(graph.nodes), graph.edges, null, 'normal'))).toEqual(
      positions(relayoutTextCards(graph.nodes, graph.edges, null, 'normal'))
    )

    const parent: Node = { id: 'p', type: 'dialogueNode', position: { x: 100, y: 200 }, data: { line: 'Oui.' } }
    const tallParent = { ...parent, height: 1500, measured: { width: 360, height: 1500 } } as Node
    for (const direction of ['LR', 'TB'] as const) {
      const at = (p: Node) =>
        textCardChildPosition({ parent: p, siblingIndex: 0, siblingHeights: [100], spacingMode: 'normal', direction })
      expect(at(tallParent)).toEqual(at(parent))
    }
  })

  it('direction TB : sous le parent, frères côte à côte dans l’ordre des réponses', () => {
    const parent: Node = { id: 'p', type: 'dialogueNode', position: { x: 100, y: 200 }, data: { line: 'Oui.' } }
    const at = (siblingIndex: number) =>
      textCardChildPosition({
        parent,
        siblingIndex,
        siblingHeights: [100, 400],
        spacingMode: 'normal',
        direction: 'TB',
      })
    const [left, right] = [at(0), at(1)]
    expect(left.y).toBe(right.y)
    expect(left.y).toBeGreaterThan(parent.position.y + estimateTextCardHeight(parent))
    expect(right.x - left.x).toBeGreaterThanOrEqual(TEXT_CARD_WIDTH)
    expect((left.x + right.x) / 2).toBe(parent.position.x)
  })

  it('la direction se lit sous nodesLRDirection, absente = LR, et traverse les deux layouts', () => {
    expect(textCardsDirection(toTextCardsWorkingLayout({ nodes: topToBottom }))).toBe('LR')
    const working = toTextCardsWorkingLayout({ nodes: topToBottom, nodesLRDirection: 'TB' })
    expect(textCardsDirection(working)).toBe('TB')
    expect(toPersistedLayout(working)).toMatchObject({ nodes: topToBottom, nodesLRDirection: 'TB' })
  })

  it('une carte à valider compte son pied Garder / Régénérer / Rejeter', () => {
    const card = { id: 'n', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: 'Oui.' } }
    const kept = estimateTextCardHeight(card)
    expect(estimateTextCardHeight({ ...card, data: { ...card.data, status: 'pending' } })).toBe(
      kept + TEXT_CARD_PENDING_FOOTER_PX
    )
    // Au doigt, ses boutons font 44 px au lieu de 26.
    const pending = { ...card, data: { ...card.data, status: 'pending' } }
    expect(estimateTextCardHeight(pending, { touch: true })).toBe(
      estimateTextCardHeight(card, { touch: true }) + TEXT_CARD_PENDING_FOOTER_PX + 18
    )
  })

  it('la rangée « + Réponse » (30 px, board `Carte`) compte dans la hauteur, avec ou sans réponses', () => {
    expect(ADD_CHOICE_ROW_PX).toBe(30)
    // En-tête 31 + marges de la réplique 38 + 1 ligne 22,72, puis « SUITE → » 28 ou une réponse
    // 20 + 20,25 et sa rangée de puces 29 (« + » seul, story 20.9 lot A).
    const suite = { data: { line: 'Oui.' } }
    expect(estimateTextCardHeight(suite)).toBe(Math.ceil(31 + 38 + 22.72 + 28 + ADD_CHOICE_ROW_PX))
    expect(estimateTextCardHeight(suite)).toBe(150)
    const withChoice = { data: { line: 'Oui.', choices: [{ text: 'Bien.' }] } }
    expect(estimateTextCardHeight(withChoice)).toBe(Math.ceil(31 + 38 + 22.72 + 20 + 20.25 + 29 + ADD_CHOICE_ROW_PX))
    expect(estimateTextCardHeight(withChoice)).toBe(191)
  })

  it('rangée de puces (story 20.9 lot A) : sur toute réponse non vide, jamais sur une réponse vide sans mécanique', () => {
    const height = (choice: Record<string, unknown>) => estimateTextCardHeight({ data: { line: 'Oui.', choices: [choice] } })
    expect(height({ text: 'Bien.' }) - height({ text: '' })).toBe(29)
    expect(height({ text: '**' })).toBe(height({ text: '' }))
    // Une réponse vide garde la rangée de ses puces existantes.
    expect(height({ text: '', respectDelta: 1 }) - height({ text: '' })).toBe(29)
    // Puces et « + » au-delà d'une ligne : une rangée de plus.
    const many = { text: 'Bien.', traitRequirements: [{ trait: 'Empathique', minValue: 5 }, { trait: 'Loyal', minValue: 5 }], respectDelta: 1 }
    expect(height(many) - height({ text: 'Bien.' })).toBe(29)
    // Ancien champ `condition` : sa puce tient à côté du « + », pas à côté d'une autre.
    const legacy = { text: 'Bien.', condition: 'FLAG_VU == true' }
    expect(height(legacy)).toBe(height({ text: 'Bien.' }))
    expect(height({ ...legacy, respectDelta: 1 }) - height({ text: 'Bien.' })).toBe(29)
  })

  it('issues d’un test, colonne à droite du texte : la réponse prend la plus haute des deux colonnes', () => {
    const height = (outcomes: Record<string, string>, text = 'Bien.') =>
      estimateTextCardHeight({ data: { line: 'Oui.', choices: [{ text, test: 'Force:12', ...outcomes }] } })
    // Réponse simple sans puce 162 et sa rangée de puces 29 (texte + puces : 49,25 px).
    // « 4 ISSUES · À ÉCRIRE » (1 + 18 px) tient à côté : aucune hauteur de plus.
    expect(height({})).toBe(162 + 29)
    expect(height({ testFailureNode: 'END' })).toBe(162 + 29)
    // 4 lignes (1 + 4 × 18 + 3 × 3 = 82 px) dépassent texte et puces de 32,75 px.
    expect(height({ testSuccessNode: 'a' })).toBe(Math.ceil(31 + 38 + 22.72 + 20 + 82 + ADD_CHOICE_ROW_PX))
    // Une réponse longue (4 lignes + puces = 110 px) dépasse les issues : sa hauteur seule compte.
    const long = 'Une réponse assez longue pour tenir sur quatre lignes de la carte, sans plus. '.repeat(2)
    expect(height({ testSuccessNode: 'a' }, long)).toBe(
      estimateTextCardHeight({ data: { line: 'Oui.', choices: [{ text: long, respectDelta: 0 }] } })
    )
  })

  it('largeur : 360 px sans test, élargie de la colonne des issues dès qu’une réponse en porte un', () => {
    const plain = { data: { line: 'Oui.', choices: [{ text: 'Bien.', targetNode: 'a' }] } }
    const withTest = { data: { line: 'Oui.', choices: [{ text: 'Bien.', targetNode: 'a' }, { text: 'Forcer', test: 'Force:12' }] } }
    expect(textCardWidth(plain)).toBe(TEXT_CARD_WIDTH)
    expect(textCardWidth({ data: { line: 'Oui.' } })).toBe(TEXT_CARD_WIDTH)
    expect(textCardWidth(withTest)).toBe(TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX)
    expect(textCardNodeSize({ type: 'dialogueNode', ...withTest }).width).toBe(TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX)
    // Un test vide n'est pas un test : pas de colonne.
    expect(textCardWidth({ data: { choices: [{ text: 'Bien.', test: '  ' }] } })).toBe(TEXT_CARD_WIDTH)
  })

  it('disposition : une carte élargie par un test ne chevauche ni sa suite ni sa voisine', () => {
    const { nodes, edges } = documentToGraph(
      {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            line: 's',
            choices: [
              { text: 'Forcer', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'b' },
              { text: 'Partir', targetNode: 'c' },
            ],
          },
          { id: 'a', line: 'a', choices: [{ text: 'Encore', test: 'Force:14', testSuccessNode: 'd' }] },
          { id: 'b', line: 'b' },
          { id: 'c', line: 'c' },
          { id: 'd', line: 'd' },
        ],
      } as UnityDocument,
      undefined
    )
    const laidOut = calculateTextCardLayout(nodes, edges, { spacingMode: 'normal' })
    const boxes = laidOut
      .filter((n) => n.type !== 'testNode')
      .map((n) => ({ id: n.id, ...n.position, ...textCardNodeSize(n) }))
    const at = (id: string) => boxes.find((box) => box.id === id)!
    expect(at('START').width).toBe(TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX)
    expect(at('c').width).toBe(TEXT_CARD_WIDTH)
    // La suite d'une carte élargie commence après son bord droit réel.
    expect(at('a').x).toBeGreaterThan(at('START').x + at('START').width)
    expect(at('d').x).toBeGreaterThan(at('a').x + at('a').width)
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        expect(overlap, `${a.id} chevauche ${b.id}`).toBe(false)
      }
    }
  })

  it('carte atteinte par deux chemins : dans la colonne du plus court', () => {
    const { nodes, edges } = documentToGraph(
      {
        schemaVersion: '1.1.0',
        nodes: [
          { id: 'START', line: 's', choices: [{ text: '1', targetNode: 'a' }, { text: '2', targetNode: 'd' }] },
          { id: 'a', line: 'a', choices: [{ text: '1', targetNode: 'b' }] },
          { id: 'b', line: 'b', choices: [{ text: '1', targetNode: 'd' }] },
          { id: 'd', line: 'd' },
        ],
      },
      undefined
    )
    const at = positionsOf(calculateTextCardLayout(nodes, edges, { spacingMode: 'normal' }))
    expect(at.d.x).toBe(at.a.x)
    expect(at.b.x).toBeGreaterThan(at.d.x)
  })

  it("de haut en bas (ordre d'avant) : frères rangés comme avant, sans position d'avant en dernier", () => {
    const card = (id: string): Node => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { line: id === 'a' ? 'Longue. '.repeat(80) : 'Court.' },
    })
    const nodes = ['START', 'a', 'b', 'c'].map(card)
    const edges: Edge[] = ['a', 'b', 'c'].map((id) => ({ id: `e-${id}`, source: 'START', target: id }))
    const laidOut = calculateTextCardLayout(nodes, edges, {
      spacingMode: 'normal',
      direction: 'TB',
      previousPositions: { START: { x: 0, y: 0 }, a: { x: 500, y: 300 }, c: { x: -100, y: 300 } },
    })
    const at = (id: string) => laidOut.find((n) => n.id === id)?.position as { x: number; y: number }
    expect(at('c').x).toBeLessThan(at('a').x)
    expect(at('a').x).toBeLessThan(at('b').x)
    for (const child of ['a', 'b', 'c']) {
      expect(at(child).y).toBeGreaterThanOrEqual(at('START').y + estimateTextCardHeight(card('START')))
    }
    expect(at('a').x - at('c').x).toBeGreaterThanOrEqual(TEXT_CARD_WIDTH)
    expect(at('b').x - at('a').x).toBeGreaterThanOrEqual(TEXT_CARD_WIDTH)
  })

  it(
    'dispose les 500 répliques de gauche à droite sans chevauchement',
    () => {
      const { nodes, edges } = documentToGraph(fixture as unknown as UnityDocument, undefined)
      const laidOut = calculateTextCardLayout(nodes, edges, { spacingMode: 'normal' })
      const cards = laidOut
        .filter((n) => n.type === 'dialogueNode')
        .map((n) => ({ ...n.position, height: estimateTextCardHeight(n) }))
      expect(cards).toHaveLength(500)

      const start = laidOut.find((n) => n.id === 'START') as Node
      expect(Math.min(...cards.map((c) => c.x))).toBe(start.position.x)

      const overlaps = cards.flatMap((a, i) =>
        cards
          .slice(i + 1)
          .filter(
            (b) =>
              Math.abs(a.x - b.x) < TEXT_CARD_WIDTH && a.y < b.y + b.height && b.y < a.y + a.height
          )
      )
      expect(overlaps).toHaveLength(0)
    },
    60_000
  )
})

describe('cartes de texte — ouverture et enregistrement', () => {
  beforeEach(() => {
    vi.mocked(documentsAPI.getDocument).mockReset()
    vi.mocked(documentsAPI.getLayout).mockReset()
    vi.mocked(documentsAPI.putDocument).mockReset().mockResolvedValue({ revision: 2 })
    vi.mocked(documentsAPI.putLayout).mockReset().mockResolvedValue({ revision: 2 })
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ textCards: true })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    return () => useUiLayoutStore.setState({ textCards: false })
  })

  it('première ouverture : LR calculée et enregistrée à part, positions TB gardées', async () => {
    serve({ nodes: topToBottom })
    await open()

    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].x).toBeGreaterThan(positions.START.x + TEXT_CARD_WIDTH)
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls[0][1].layout as {
      nodes: unknown
      nodesLR: Record<string, unknown>
    }
    expect(saved.nodes).toEqual(topToBottom)
    expect(saved.nodesLR.START).toEqual(positions.START)
    await vi.waitFor(() => expect(useGraphStore.getState().layoutRevision).toBe(2))
  })

  it("première ouverture par un invité : disposition calculée, rien d'enregistré", async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
    serve({ nodes: topToBottom })
    await open()

    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].x).toBeGreaterThan(positions.START.x + TEXT_CARD_WIDTH)
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
  })

  it('ouverture suivante : positions LR reprises sans recalcul ni écriture', async () => {
    const stored = {
      START: { x: 11, y: 12 },
      'node-a': { x: 700, y: 1 },
      'node-b': { x: 701, y: 2 },
      'node-c': { x: 702, y: 3 },
    }
    serve({ nodes: topToBottom, nodesLR: stored })
    await open()

    expect(positionsOf(useGraphStore.getState().nodes)).toEqual(stored)
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
  })

  it('enregistre un déplacement dans les positions LR seulement', async () => {
    serve({ nodes: topToBottom, nodesLR: { START: { x: 11, y: 12 } } })
    await open()
    useGraphStore.getState().updateNodePosition('START', { x: 90, y: 90 })
    await useGraphStore.getState().saveDialogue()

    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout as {
      nodes: unknown
      nodesLR: Record<string, unknown>
    }
    expect(saved.nodes).toEqual(topToBottom)
    expect(saved.nodesLR.START).toEqual({ x: 90, y: 90 })

    // La seconde sauvegarde part du layout resté en mémoire : toujours la même séparation.
    useGraphStore.getState().updateNodePosition('START', { x: 91, y: 91 })
    await useGraphStore.getState().saveDialogue()
    const again = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout as {
      nodes: unknown
    }
    expect(again.nodes).toEqual(topToBottom)
  })

  it('repli JSON brut sans layout : la disposition LR ne prend pas la place des positions TB', async () => {
    vi.mocked(documentsAPI.getLayout).mockRejectedValue({ response: { status: 404 } })
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(document), 'doc')
    await useGraphStore.getState().saveDialogue()

    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout as {
      nodes: unknown
      nodesLR: Record<string, unknown>
    }
    expect(saved.nodes).toEqual({})
    expect(Object.keys(saved.nodesLR)).toContain('START')
  })

  it('frappe et glisser en scène : même document que la voie complète, sans reprojection', async () => {
    const stored = { START: { x: 11, y: 12 } }
    const edit = () => {
      const { nodes, updateNode } = useGraphStore.getState()
      const node = nodes.find((n) => n.id === 'START') as Node
      updateNode('START', { data: { ...node.data, line: 'Nouvelle réplique' } })
    }
    useUiLayoutStore.setState({ textCards: false })
    serve({ nodes: topToBottom })
    await open()
    edit()
    const reference = graphToDocument(useGraphStore.getState().nodes, useGraphStore.getState().edges)

    useUiLayoutStore.setState({ textCards: true })
    useGraphStore.getState().resetGraph()
    serve({ nodes: topToBottom, nodesLR: stored })
    await open()
    const untouched = useGraphStore.getState().nodes.find((n) => n.id === 'node-a')
    const edgesBefore = useGraphStore.getState().edges
    edit()
    useGraphStore.getState().updateNodePosition('START', { x: 40, y: 50 })

    const state = useGraphStore.getState()
    expect(state.nodes.find((n) => n.id === 'node-a')).toBe(untouched)
    expect(state.edges).toBe(edgesBefore)
    expect(graphToDocument(state.nodes, state.edges)).toEqual(reference)
    expect((state.document as { nodes: Array<{ line: string }> }).nodes[0].line).toBe(
      'Nouvelle réplique'
    )
    expect((state.layout as { nodes: Record<string, unknown> }).nodes.START).toEqual({
      x: 40,
      y: 50,
    })
    expect(state.hasUnsavedChanges).toBe(true)
    state.undo()
    state.undo()
  })

  it("« De haut en bas (ordre d'avant) » : frères dans l'ordre TB, rangé sous nodesLR, un seul Ctrl+Z", async () => {
    const piled = Object.fromEntries(Object.keys(topToBottom).map((id) => [id, { x: 0, y: 0 }]))
    serve({ nodes: topToBottom, nodesLR: piled })
    await open()
    await useGraphStore.getState().applyAutoLayout('dagre', 'TB')

    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].y).toBeGreaterThan(positions.START.y)
    // Barre de test (sans position d'avant) après `node-c` ; ses issues a puis b comme avant.
    expect(positions['node-a'].x).toBeLessThan(positions['node-b'].x)
    await useGraphStore.getState().saveDialogue()
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout
    expect(saved).toMatchObject({ nodes: topToBottom, nodesLR: { START: positions.START } })

    useGraphStore.getState().undo()
    expect(positionsOf(useGraphStore.getState().nodes)).toEqual(piled)
  })

  it('« De gauche à droite » : cartes en LR, positions TB intactes', async () => {
    const piled = Object.fromEntries(Object.keys(topToBottom).map((id) => [id, { x: 0, y: 0 }]))
    serve({ nodes: topToBottom, nodesLR: piled })
    await open()
    await useGraphStore.getState().applyAutoLayout('dagre', 'LR')

    const positions = positionsOf(useGraphStore.getState().nodes)
    for (const child of ['node-a', 'node-b', 'node-c']) {
      expect(positions[child].x).toBeGreaterThan(positions.START.x + TEXT_CARD_WIDTH)
    }
    await useGraphStore.getState().saveDialogue()
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout
    expect(saved).toMatchObject({ nodes: topToBottom, nodesLR: { START: positions.START } })
  })

  it('annuler puis rétablir une frappe en scène rend la réplique et le document', async () => {
    serve({ nodes: topToBottom, nodesLR: { START: { x: 11, y: 12 } } })
    await open()
    const lines = () => {
      const { nodes, document: stored } = useGraphStore.getState()
      return [
        nodes.find((n) => n.id === 'START')?.data.line,
        (stored as { nodes: Array<{ id: string; line: string }> }).nodes.find(
          (n) => n.id === 'START'
        )?.line,
      ]
    }
    const { nodes, updateNode } = useGraphStore.getState()
    const node = nodes.find((n) => n.id === 'START') as Node
    updateNode('START', { data: { ...node.data, line: 'Nouvelle réplique' } })
    expect(lines()).toEqual(['Nouvelle réplique', 'Nouvelle réplique'])

    useGraphStore.getState().undo()
    expect(lines()).toEqual(['Bonjour', 'Bonjour'])
    useGraphStore.getState().redo()
    expect(lines()).toEqual(['Nouvelle réplique', 'Nouvelle réplique'])
  })

  it('un glisser seul marque le document à enregistrer, sauf demande contraire', async () => {
    serve({ nodes: topToBottom, nodesLR: { START: { x: 11, y: 12 } } })
    await open()
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)

    useGraphStore.getState().updateNodePosition('START', { x: 40, y: 50 }, true)
    expect(positionsOf(useGraphStore.getState().nodes).START).toEqual({ x: 40, y: 50 })
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)

    useGraphStore.getState().updateNodePosition('START', { x: 60, y: 70 })
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
  })

  it('hors scène : le document garde ses positions TB et ses positions LR', async () => {
    useUiLayoutStore.setState({ textCards: false })
    serve({ nodes: topToBottom, nodesLR: { START: { x: 11, y: 12 } } })
    await open()

    expect(positionsOf(useGraphStore.getState().nodes)).toEqual(topToBottom)
    useGraphStore.getState().updateNodePosition('START', { x: 5, y: 5 })
    await useGraphStore.getState().saveDialogue()
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout
    expect(saved).toMatchObject({
      nodes: { START: { x: 5, y: 5 } },
      nodesLR: { START: { x: 11, y: 12 } },
    })
  })

  it('passer de la scène à la section Graphe de / et retour : positions de chaque vue, état « à valider » gardé', async () => {
    const stored = {
      START: { x: 11, y: 12 },
      'node-a': { x: 700, y: 1 },
      'node-b': { x: 701, y: 2 },
      'node-c': { x: 702, y: 3 },
    }
    serve({ nodes: topToBottom, nodesLR: stored })
    await open()
    useGraphStore.setState({
      nodes: useGraphStore
        .getState()
        .nodes.map((n) => (n.id === 'node-c' ? { ...n, data: { ...n.data, status: 'pending' } } : n)),
    })
    useGraphStore.getState().updateNodePosition('START', { x: 20, y: 20 })

    useGraphStore.getState().setTextCardsMode(false)
    let state = useGraphStore.getState()
    expect(useUiLayoutStore.getState().textCards).toBe(false)
    expect(positionsOf(state.nodes)).toEqual(topToBottom)
    expect(state.nodes.find((n) => n.id === 'node-c')?.data.status).toBe('pending')
    expect(state.undoStack).toEqual([])

    useGraphStore.getState().setTextCardsMode(true)
    state = useGraphStore.getState()
    expect(positionsOf(state.nodes)).toEqual({ ...stored, START: { x: 20, y: 20 } })
    expect(state.nodes.find((n) => n.id === 'node-c')?.data.status).toBe('pending')
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
  })

  it('dialogue ouvert hors scène puis affiché en scène sans positions LR : disposition calculée et enregistrée', async () => {
    useUiLayoutStore.setState({ textCards: false })
    serve({ nodes: topToBottom })
    await open()

    useGraphStore.getState().setTextCardsMode(true)
    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].x).toBeGreaterThan(positions.START.x + TEXT_CARD_WIDTH)
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls[0][1].layout as {
      nodes: unknown
      nodesLR: Record<string, unknown>
    }
    expect(saved.nodes).toMatchObject(topToBottom)
    expect(saved.nodesLR.START).toEqual(positions.START)
  })

  it('« Disposer ▾ » enregistre la direction avec les cartes, sans toucher aux positions TB', async () => {
    serve({ nodes: topToBottom, nodesLR: { START: { x: 11, y: 12 } } })
    await open()
    await useGraphStore.getState().applyAutoLayout('dagre', 'TB')
    expect(textCardsDirection(useGraphStore.getState().layout)).toBe('TB')
    await useGraphStore.getState().saveDialogue()
    const saved = vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout
    expect(saved).toMatchObject({ nodes: topToBottom, nodesLRDirection: 'TB' })

    await useGraphStore.getState().applyAutoLayout('dagre', 'LR')
    expect(textCardsDirection(useGraphStore.getState().layout)).toBe('LR')
  })

  it('lecture seule (non invité) : première ouverture en scène sans écriture du layout', async () => {
    serve({ nodes: topToBottom })
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document,
      schemaVersion: '1.1.0',
      revision: 1,
      capabilities: { can_edit: false },
    } as never)
    await open()

    expect(useGraphStore.getState().canEditDocument).toBe(false)
    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].x).toBeGreaterThan(positions.START.x + TEXT_CARD_WIDTH)
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
  })

  it.each(['LR', 'TB'] as const)(
    'scène (%s) : une réplique sans position LR (créée hors scène) se pose à côté de son parent',
    async (direction) => {
      const partial = {
        START: { x: 500, y: 600 },
        'node-a': { x: 1000, y: 0 },
        'node-b': { x: 1000, y: 300 },
        'test-node-START-choice-0': { x: 1000, y: 500 },
      }
      serve({ nodes: topToBottom, nodesLR: partial, nodesLRDirection: direction })
      await open()

      const positions = positionsOf(useGraphStore.getState().nodes)
      expect(positions['node-a']).toEqual(partial['node-a'])
      const start = useGraphStore.getState().nodes.find((n) => n.id === 'START') as Node
      if (direction === 'LR') {
        expect(positions['node-c'].x).toBeGreaterThan(partial.START.x + TEXT_CARD_WIDTH)
      } else {
        expect(positions['node-c'].y).toBeGreaterThan(partial.START.y + estimateTextCardHeight(start))
        // Seconde réponse de START : à droite de la barre de test, première réponse.
        expect(positions['node-c'].x).toBeGreaterThan(partial.START.x)
      }
    }
  )

  it('bascule vers la scène : cartes sans parent placé empilées sur l’estimation, jamais la hauteur mesurée', async () => {
    useUiLayoutStore.setState({ textCards: false })
    serve({ nodes: topToBottom, nodesLR: { 'node-a': { x: 1000, y: 0 } } })
    await open()
    // Mesure du DOM écrite dans le store par React Flow (section Graphe de /) : 1 500 px.
    useGraphStore.setState({
      nodes: useGraphStore
        .getState()
        .nodes.map((n) => ({ ...n, height: 1500, measured: { width: 360, height: 1500 } }) as Node),
    })

    useGraphStore.getState().setTextCardsMode(true)
    const nodes = useGraphStore.getState().nodes
    // node-a seul est placé : START (sans parent) et ses suites forment la pile, à droite.
    const piled = ['START', 'node-b', 'node-c']
      .map((id) => nodes.find((n) => n.id === id) as Node)
      .sort((a, b) => a.position.y - b.position.y)
    expect(new Set(piled.map((n) => n.position.x)).size).toBe(1)
    for (let i = 1; i < piled.length; i++) {
      expect(piled[i].position.y - piled[i - 1].position.y).toBe(
        estimateTextCardHeight(piled[i - 1]) + GRAPH_PARENT_TO_CHILD_CLEARANCE_Y
      )
    }
  })

  it('section Graphe de / : une réplique créée en scène (absente de nodes) se pose sous son parent, jamais à x = 0', async () => {
    useUiLayoutStore.setState({ textCards: false })
    const withoutC = {
      START: { x: 500, y: 0 },
      'node-a': { x: 200, y: 400 },
      'node-b': { x: 500, y: 400 },
    }
    serve({ nodes: withoutC, nodesLR: topToBottom })
    await open()

    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-a']).toEqual(withoutC['node-a'])
    expect(positions['node-c'].y).toBeGreaterThan(withoutC.START.y)
    expect(positions['node-c'].x).toBeGreaterThan(withoutC.START.x)
  })

  it('bascule vers la scène : une réplique absente de nodesLR se pose à côté de son parent', async () => {
    useUiLayoutStore.setState({ textCards: false })
    serve({ nodes: topToBottom, nodesLR: { START: { x: 500, y: 600 }, 'node-a': { x: 1000, y: 0 } } })
    await open()

    useGraphStore.getState().setTextCardsMode(true)
    const positions = positionsOf(useGraphStore.getState().nodes)
    expect(positions['node-c'].x).toBeGreaterThan(500 + TEXT_CARD_WIDTH)
    expect(positions['node-c']).not.toEqual(topToBottom['node-c'])
    // Suite d'une issue : à côté de la carte de la réponse, la barre n'est pas son parent.
    expect(positions['node-b'].x).toBe(positions['node-c'].x)
  })
})


describe('paliers « lire » et « situer » : texte sur la place réservée à la carte', () => {
  const card = (line: string, choices = [{ text: 'Oui.' }, { text: 'Non.' }]) => ({ data: { line, choices } })

  it('lire : la réplique occupe la place que la carte garde de son palier « écrire », jamais plus', () => {
    const long = card('Une phrase assez longue pour remplir des lignes. '.repeat(10))
    const lines = readTierLineCount(long)
    expect(lines).toBeGreaterThan(2)
    expect(35 + 20 + lines * READ_LINE_PX + 2 * READ_CHOICE_ROW_PX).toBeLessThanOrEqual(
      estimateTextCardHeight(long)
    )
  })

  it('lire : deux lignes au moins, même pour une carte courte', () => {
    // Depuis 20.9, la rangée de puces de chaque réponse agrandit la carte : plus de lignes qu'avant (2).
    expect(readTierLineCount(card('Bonjour.', []))).toBe(3)
    expect(readTierLineCount(card('Bonjour.'))).toBe(4)
  })

  it('situer : sans titre, la rangée du titre revient au texte', () => {
    const node = card('Une phrase assez longue pour remplir des lignes. '.repeat(10))
    const withTitle = situateTierLineCount(node, true)
    const withoutTitle = situateTierLineCount(node, false)
    expect(withoutTitle).toBeGreaterThanOrEqual(withTitle)
    expect(39 + 24 + withoutTitle * SITUATE_LINE_PX).toBeLessThanOrEqual(estimateTextCardHeight(node))
    expect(39 + 24 + SITUATE_TITLE_ROW_PX + withTitle * SITUATE_LINE_PX).toBeLessThanOrEqual(
      estimateTextCardHeight(node)
    )
  })

  it.each([
    [
      '*La cloche de la nef se tait enfin, très lentement.* « Écoutez. » Puis rien.',
      'La cloche de la nef se tait enfin, très lentement.',
    ],
    ['Ha. Vous parlerez de respect, et moi de prix. Puis rien.', 'Ha. Vous parlerez de respect, et moi de prix.'],
    ['« Qui va là, à cette heure de la nuit ? » demande-t-il.', '« Qui va là, à cette heure de la nuit ? »'],
    ['Trois points de suspension, puis plus rien du tout… la suite.', 'Trois points de suspension, puis plus rien du tout…'],
    ['Court. Sans autre point final ensuite', 'Court. Sans autre point final ensuite'],
    ['', ''],
  ])('première phrase de « %s »', (line, expected) => {
    expect(firstSentence(line)).toBe(expected)
  })
})

describe('estimateTextCardHeight au doigt (story 20.18 lot B)', () => {
  const card = (choices: Array<Record<string, unknown>>) => ({
    data: { line: 'Ah. Une présence.', choices },
  })

  it('sans pointeur grossier : estimation de la souris, à l’identique', () => {
    const node = card([{ choiceId: 'c', text: 'Répare ma lame.' }])
    expect(estimateTextCardHeight(node)).toBe(estimateTextCardHeight(node, { touch: false }))
  })

  it('pointeur grossier : rangée de puces à 44 px avec « ■ Fin », « + Réponse » à 44 px', () => {
    const viewport = mockViewportWidth(1300, { coarsePointer: true })
    try {
      const node = card([{ choiceId: 'c', text: 'Répare ma lame.' }])
      const mouse = estimateTextCardHeight(node, { touch: false })
      // Rangée : 9 + 44 au lieu de 29 ; pied : 44 au lieu de 30.
      expect(estimateTextCardHeight(node)).toBe(mouse + (9 + 44 - 29) + (44 - ADD_CHOICE_ROW_PX))
    } finally {
      viewport.restore()
    }
  })

  it('au doigt : une réponse reliée n’a pas « ■ Fin », le texte rétréci se replie plus tôt', () => {
    const linked = card([{ choiceId: 'c', text: 'Répare ma lame.', targetNode: 'node-b' }])
    expect(estimateTextCardHeight(linked, { touch: true })).toBe(
      estimateTextCardHeight(linked, { touch: false }) + (9 + 44 - 29) + (44 - ADD_CHOICE_ROW_PX)
    )
    // 40 caractères : une ligne à la souris (44), deux au doigt (36).
    const long = card([{ choiceId: 'c', text: 'x'.repeat(40), targetNode: 'node-b' }])
    // Arrondi au pixel supérieur : écart à moins d'un pixel près.
    const delta = estimateTextCardHeight(long, { touch: true }) - estimateTextCardHeight(long, { touch: false })
    expect(Math.abs(delta - (20.25 + (9 + 44 - 29) + (44 - ADD_CHOICE_ROW_PX)))).toBeLessThan(1)
  })

  it('au doigt : « SUITE → » d’une réplique sans réponse à 44 px, inchangée à la souris', () => {
    const node = card([])
    expect(estimateTextCardHeight(node, { touch: true })).toBe(
      estimateTextCardHeight(node, { touch: false }) + (44 - 28) + (44 - ADD_CHOICE_ROW_PX)
    )
  })

  it('au doigt : puces sur deux rangées, 8 px entre elles', () => {
    const node = card([
      {
        choiceId: 'c',
        text: 'Je reviendrai.',
        targetNode: 'node-b',
        traitRequirements: [{ trait: 'Courage', minValue: 2 }],
        respectDelta: 1,
      },
    ])
    const mouse = estimateTextCardHeight(node, { touch: false })
    // Souris : « Courage ≥ 2 », « Respect +1 », « + » sur une rangée de 29 ; doigt : deux rangées.
    expect(estimateTextCardHeight(node, { touch: true })).toBe(
      mouse - 29 + (9 + 2 * 44 + 8) + (44 - ADD_CHOICE_ROW_PX)
    )
  })
})
