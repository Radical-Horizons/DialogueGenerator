/**
 * Pose d'une réponse de génération : quelles cartes entrent, à quoi elles se relient, en une seule
 * étape d'annulation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import { openScene } from '../testFixtures/openScene'
import { useGraphStore } from '../store/graphStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { toastManager } from '../store/toastStore'
import * as graphAPI from '../api/graph'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../utils/contextDroppingOverlay'
import { normalizeTestBars } from '../utils/graphNormalizers'

vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  validateGraph: vi.fn(),
}))
vi.mock('../store/toastStore', () => ({ toastManager: { show: vi.fn() } }))

const state = () => useGraphStore.getState()
const apply = (...args: Parameters<ReturnType<typeof state>['applyGenerateNodeResponse']>) =>
  state().applyGenerateNodeResponse(...args)
const card = (id: string) => state().nodes.find((n) => n.id === id)
const choices = (id: string) => card(id)?.data.choices as Array<Record<string, unknown>>
const reply = (id: string) => ({ id, speaker: 'PNJ', line: `Réplique ${id}` })
const node = (id: string, data: Record<string, unknown> = {}, x = 0): Node => ({
  id,
  type: 'dialogueNode',
  position: { x, y: 0 },
  data: { id, speaker: 'PNJ', line: id, ...data },
})

function open(parentChoices: Array<Record<string, unknown>> | undefined, others: Node[] = []) {
  state().resetGraph()
  openScene({
    ...normalizeTestBars([node('p', parentChoices ? { choices: parentChoices } : {}), ...others], []),
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  useTemplateSessionStore.getState().clearTemplateSession()
  open([{ choiceId: 'c0', text: 'Un' }, { choiceId: 'c1', text: 'Deux' }])
})
afterEach(() => vi.restoreAllMocks())

describe('applyGenerateNodeResponse — réponse visée', () => {
  it('une réplique, reliée à sa réponse, À VALIDER, en une étape que CTRL+Z retire entière', async () => {
    const before = structuredClone(state().document)
    const result = await apply(
      'p',
      {
        node: reply('g1'),
        suggested_connections: [{ from: 'p', to: 'g1', via_choice_index: 1, connection_type: 'choice' }],
        context_gdd_content_fingerprint: 'empreinte',
        context_gdd_selections: { characters_full: ['Akthar'] },
      },
      { instructions: 'Plus sec', generate_all_choices: false, target_choice_index: 1 },
    )
    expect(result).toEqual({ nodeId: 'g1', batchInfo: undefined })
    expect(card('g1')?.data).toMatchObject({
      status: 'pending',
      lastGenerationInstructions: 'Plus sec',
      contextGddContentFingerprint: 'empreinte',
      gddContextSelectionsSnapshot: { characters_full: ['Akthar'] },
    })
    expect(card('g1')?.data.displayName).toEqual(expect.any(String))
    expect(choices('p').map((c) => c.targetNode)).toEqual([undefined, 'g1'])
    expect(state().edges).toHaveLength(1)
    expect(state().dialogueMetadata).toMatchObject({ node_count: 2, edge_count: 1 })
    expect(state()).toMatchObject({ isGenerating: false, hasUnsavedChanges: true })
    expect(state().undoStack).toHaveLength(1)

    state().undo()
    expect(state().nodes.map((n) => n.id)).toEqual(['p'])
    expect(state().document).toEqual(before)
  })

  it('sans lien proposé, la réplique se relie quand même à la réponse visée', async () => {
    await apply('p', { node: reply('g1') }, { generate_all_choices: false, target_choice_index: 0 })
    expect(choices('p')[0].targetNode).toBe('g1')
  })

  it('se pose entre les cartes de ses sœurs, à leur hauteur réelle', async () => {
    const long = 'Une très longue réplique qui prend plusieurs lignes. '.repeat(12)
    open(
      [
        { choiceId: 'c0', text: 'Un', targetNode: 'a' },
        { choiceId: 'c1', text: 'Deux' },
      ],
      [node('a', { line: long }, 500)],
    )
    await apply('p', { node: reply('tall') }, { generate_all_choices: false, target_choice_index: 1 })
    const afterTall = card('tall')!.position.y

    open(
      [
        { choiceId: 'c0', text: 'Un', targetNode: 'a' },
        { choiceId: 'c1', text: 'Deux' },
      ],
      [node('a', { line: 'Court.' }, 500)],
    )
    await apply('p', { node: reply('short') }, { generate_all_choices: false, target_choice_index: 1 })
    expect(afterTall).toBeGreaterThan(card('short')!.position.y)
  })

  it('lien inexploitable — sans cible, ou réponse non désignée — ignoré', async () => {
    await apply(
      'p',
      {
        node: reply('g1'),
        suggested_connections: [
          { from: 'p', connection_type: 'choice', via_choice_index: 1 },
          { from: 'p', to: 'g1', connection_type: 'choice', via_choice_index: null },
          { to: 'g1', connection_type: 'test-success' },
        ],
      },
      { generate_all_choices: false, target_choice_index: 0 },
    )
    expect(state().edges.map(({ source, target }) => [source, target])).toEqual([['p', 'g1']])
    expect(choices('p').map((c) => c.targetNode)).toEqual(['g1', undefined])
  })
})

describe('applyGenerateNodeResponse — toutes les réponses', () => {
  it('chaque réplique prend sa réponse, l’avancement va de 0 au total, la parente ne bouge pas', async () => {
    const progress: Array<[number, number]> = []
    const position = { ...card('p')!.position }
    const result = await apply(
      'p',
      {
        nodes: [reply('g1'), reply('g2')],
        // Noms Pydantic, sans l'alias.
        suggested_connections: [
          { from_node: 'p', to_node: 'g2', via_choice_index: 0, connection_type: 'choice' },
          { from_node: 'p', to_node: 'g1', via_choice_index: 1, connection_type: 'choice' },
        ],
        connected_choices_count: 2,
        batch_count: 2,
        warnings: ['Test hors catalogue', 'Autre'],
      },
      { onBatchProgress: (current: number, total: number) => progress.push([current, total]) },
    )
    expect(result).toEqual({
      nodeId: 'g1',
      batchInfo: { generatedChoices: 2, connectedChoices: 2, failedChoices: 0, totalChoices: 2 },
    })
    expect(choices('p').map((c) => c.targetNode)).toEqual(['g2', 'g1'])
    expect(card('g1')?.data.status).toBe('accepted')
    expect(card('g1')?.data).not.toHaveProperty('lastGenerationInstructions')
    expect(card('p')?.position).toEqual(position)
    expect(card('g1')?.position).not.toEqual(card('g2')?.position)
    expect(progress).toEqual([[0, 2], [1, 2], [2, 2]])
    expect(state().undoStack).toHaveLength(1)
    expect(toastManager.show).toHaveBeenCalledExactlyOnceWith('Test hors catalogue\nAutre', 'warning', 8000)
  })

  it('sans lien proposé : dans l’ordre des réponses, une réplique en trop reste détachée', async () => {
    await apply('p', { nodes: [reply('g1'), reply('g2'), reply('g3')] })
    expect(choices('p').map((c) => c.targetNode)).toEqual(['g1', 'g2'])
    expect(card('g3')).toBeDefined()
    expect(state().edges).toHaveLength(2)
  })

  it('réplique sans réponse : la première reçue est sa suite', async () => {
    open(undefined)
    await apply('p', { nodes: [reply('g1')] })
    expect(card('p')?.data.nextNode).toBe('g1')
    expect(state().edges[0]).toMatchObject({ source: 'p', target: 'g1', label: 'Suivant' })
  })

  it('issues d’un test : port nommé avec ou sans « test- », jamais de fil direct', async () => {
    open([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
    const bar = 'test-node-p-choice-0'
    await apply(
      'p',
      {
        nodes: [reply('g1'), reply('g2')],
        suggested_connections: [
          { from: bar, to: 'g1', connection_type: 'test-failure' },
          { from: bar, to: 'g2', connection_type: 'critical-success' },
        ],
      },
      { target_choice_index: 0 },
    )
    expect(choices('p')[0]).toMatchObject({ testFailureNode: 'g1', testCriticalSuccessNode: 'g2' })
    expect(choices('p')[0].targetNode).toBeUndefined()
    expect(state().edges.filter((e) => e.source === 'p').map((e) => e.target)).toEqual([bar])
  })
})

describe('applyGenerateNodeResponse — refus', () => {
  it('parente partie : erreur, plus rien en cours, rien d’écrit', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { nodes, undoStack } = state()
    await expect(apply('absente', { node: reply('g1') })).rejects.toThrow('Réplique parente absente introuvable')
    expect(state().isGenerating).toBe(false)
    expect(state().nodes).toBe(nodes)
    expect(state().undoStack).toBe(undoStack)
    expect(error).toHaveBeenCalledOnce()
  })
})

describe('generateFromNode', () => {
  const generated = { node: reply('g1'), suggested_connections: [], parent_node_id: 'p' }

  it('test vide retiré du contenu envoyé, les autres réponses telles quelles', async () => {
    open([{ choiceId: 'c0', text: 'Un', test: '  ' }, { choiceId: 'c1', text: 'Deux', test: 'Force:12' }])
    vi.mocked(graphAPI.generateNode).mockResolvedValue(generated)
    await state().generateFromNode('p', 'Suite', { target_choice_index: 0 })
    expect(vi.mocked(graphAPI.generateNode).mock.calls[0][0].parent_node_content.choices).toEqual([
      { choiceId: 'c0', text: 'Un' },
      { choiceId: 'c1', text: 'Deux', test: 'Force:12' },
    ])
  })

  it('`beforeApply` reçoit la réponse et sa scène ; `null` : rien à poser', async () => {
    vi.mocked(graphAPI.generateNode).mockResolvedValue(generated)
    const beforeApply = vi.fn().mockResolvedValue(null)
    await expect(state().generateFromNode('p', '', { beforeApply })).resolves.toEqual({ nodeId: null })
    expect(beforeApply).toHaveBeenCalledExactlyOnceWith(generated, expect.objectContaining({ loadSeq: state().activeLoadSeq }))
    expect(state().nodes).toHaveLength(1)
    expect(state().isGenerating).toBe(false)

    beforeApply.mockResolvedValue({ ...generated, node: reply('g2') })
    await expect(state().generateFromNode('p', '', { beforeApply })).resolves.toMatchObject({ nodeId: 'g2' })
  })

  it('appel en échec, ou parente inconnue : l’erreur remonte, plus rien en cours', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(graphAPI.generateNode).mockRejectedValue(new Error('503'))
    await expect(state().generateFromNode('p', '', {})).rejects.toThrow('503')
    expect(state().isGenerating).toBe(false)
    await expect(state().generateFromNode('absente', '', {})).rejects.toThrow('Réplique parente absente introuvable')
    expect(graphAPI.generateNode).toHaveBeenCalledOnce()
    expect(state().isGenerating).toBe(false)
  })
})

describe('contrôle du contexte après une génération', () => {
  const overlay = { ...DEFAULT_CONTEXT_DROPPING_RULES }
  const report = { summary: '', case_count: 2, cases: [], rules_profile_effective: 'strict', message: null }
  const warning = () => useTemplateSessionStore.getState().contextDroppingWarning

  beforeEach(() => useTemplateSessionStore.getState().setContextDroppingRulesOverlay(overlay))

  it('compte les cas quand le rapport n’a pas de résumé', async () => {
    vi.mocked(graphAPI.detectContextDropping).mockResolvedValue(report as never)
    await apply('p', { node: reply('g1') }, { target_choice_index: 0 })
    await vi.waitFor(() => expect(warning()).toBe('Fiches non utilisées : 2 cas'))
  })

  it('règles changées entre-temps : le rapport ne vaut plus', async () => {
    let answer: (value: never) => void = () => {}
    vi.mocked(graphAPI.detectContextDropping).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await apply('p', { node: reply('g1') }, { target_choice_index: 0 })
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay({ ...overlay })
    answer(report as never)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(warning()).toBeNull()
  })

  it('contrôle en échec : la génération reste posée', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(graphAPI.detectContextDropping).mockRejectedValue(new Error('non'))
    await apply('p', { node: reply('g1') }, { target_choice_index: 0 })
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce())
    expect(card('g1')).toBeDefined()
  })
})
