/**
 * Story 20.19 lot B : fenêtre « Renommer une mécanique… ». Occurrences listées avant Appliquer,
 * cible hors catalogue refusée, scène ouverte renommée en une étape d'undo, autres scènes écrites
 * par le serveur (lecture seule dite), lien « Renommer… » d'une valeur hors catalogue.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { RenameMechanicWindow } from '../shell/sceneParts'
import { RenameMechanicHost } from './RenameMechanicHost'
import { CatalogRefusal } from '../../shared/CatalogRefusal'
import { useGraphStore } from '../../../store/graphStore'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { useRenameMechanicStore } from '../../../store/renameMechanicStore'
import { documentToGraph } from '../../../utils/documentToGraph'
import { normalizeTestBars } from '../../../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../../../utils/syncDocLayout'
import { buildSavePayload } from '../../../utils/graphSavePayload'
import { traitCatalogResource } from '../../../hooks/useTraitCatalog'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import { applyMechanicRename, previewMechanicRename } from '../../../api/mechanicsRename'

vi.mock('../../../api/graph', () => ({}))
vi.mock('../../../api/traitCatalog', () => ({
  getTraitCatalog: vi.fn().mockResolvedValue({
    traits: [
      { label: 'Empathique', aliases: [], axis: 'Empathique_Froide', sphere: 'Caractère', pole: 'positive' },
      { label: 'Loyale', aliases: ['Loyal'], axis: 'Loyale_Traîtresse', sphere: 'Caractère', pole: 'positive' },
    ],
  }),
}))
vi.mock('../../../api/flags', () => ({
  listFlags: vi.fn().mockResolvedValue({ flags: [{ id: 'CADRAN_EMPORTE' }] }),
}))
vi.mock('../../../api/mechanicsRename', () => ({
  previewMechanicRename: vi.fn(),
  applyMechanicRename: vi.fn(),
}))

const DOCUMENT = {
  schemaVersion: '1.1.0',
  title: 'La dette',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'La dette ?',
      choices: [
        { choiceId: 'c0', text: 'Je paie.', traitRequirements: [{ trait: 'Empatique', minValue: 3 }], targetNode: 'END' },
        { choiceId: 'c1', text: 'Plus tard.', traitRequirements: [{ trait: 'empatique', minValue: 1 }], targetNode: 'END' },
      ],
    },
  ],
}

function load() {
  const document = JSON.parse(JSON.stringify(DOCUMENT)) as Record<string, unknown>
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document,
    layout,
    documentId: 'la-dette',
    dialogueFlagBindings: [],
    undoStack: [],
    redoStack: [],
  } as never)
}

const traitsOf = () =>
  (buildSavePayload(useGraphStore.getState()).document as typeof DOCUMENT).nodes[0].choices.map(
    (choice) => choice.traitRequirements[0].trait,
  )

const windowEl = () => screen.getByTestId('rename-mechanic-window')
const apply = () => screen.getByTestId('rename-mechanic-apply')

function openWindow(prefill: { kind: 'trait'; from: string } | null = { kind: 'trait', from: 'Empatique' }) {
  render(<RenameMechanicHost allowed />)
  act(() => useRenameMechanicStore.getState().openRename(prefill))
}

describe('RenameMechanicWindow (story 20.19 lot B)', () => {
  beforeAll(async () => {
    await RenameMechanicWindow.preload()
    await traitCatalogResource.ensureLoaded()
    await flagCatalogResource.ensureLoaded()
  })
  beforeEach(() => {
    load()
    vi.mocked(previewMechanicRename).mockReset()
    vi.mocked(applyMechanicRename).mockReset()
    useRenameMechanicStore.setState({ open: false, prefill: null, trigger: null, allowed: false })
  })

  it('cette scène : occurrences listées, Appliquer renomme en une étape d’undo, CTRL+Z rend tout', async () => {
    openWindow()
    expect(screen.getByRole('dialog', { name: 'Renommer une mécanique' })).toBeInTheDocument()
    expect(screen.getByTestId('rename-mechanic-from')).toHaveValue('Empatique')
    expectInactive(apply(), 'Choisir la nouvelle mécanique.')

    fireEvent.change(screen.getByTestId('rename-mechanic-to'), { target: { value: 'empathique' } })
    expect(screen.getByTestId('rename-mechanic-count')).toHaveTextContent('2 OCCURRENCES · 1 SCÈNE')
    const group = within(windowEl()).getByTestId('rename-mechanic-group')
    expect(group).toHaveTextContent('La dette')
    expect(group).toHaveTextContent('Réplique « La dette ? » · réponse 1 · trait requis')
    expect(group).toHaveTextContent('Réplique « La dette ? » · réponse 2 · trait requis')
    expect(apply()).not.toHaveAttribute('aria-disabled')

    fireEvent.click(apply())
    await waitFor(() => expect(traitsOf()).toEqual(['Empathique', 'Empathique']))
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
    expect(screen.getByTestId('rename-mechanic-summary')).toHaveTextContent(
      '2 occurrences renommées en « Empathique » dans 1 scène.',
    )
    expect(previewMechanicRename).not.toHaveBeenCalled()

    act(() => useGraphStore.getState().undo())
    expect(traitsOf()).toEqual(['Empatique', 'empatique'])
  })

  it('cible hors catalogue : refusée avec la suggestion, Appliquer reste grisé', () => {
    openWindow()
    const to = screen.getByTestId('rename-mechanic-to')
    fireEvent.change(to, { target: { value: 'Empatiqe' } })
    fireEvent.blur(to)
    expect(within(windowEl()).getByRole('alert')).toHaveTextContent('Empatiqe')
    expect(within(windowEl()).getByRole('button', { name: 'Empathique' })).toBeInTheDocument()
    expectInactive(apply(), 'Choisir la nouvelle mécanique.')
    fireEvent.click(within(windowEl()).getByRole('button', { name: 'Empathique' }))
    expect(to).toHaveValue('Empathique')
    expect(apply()).not.toHaveAttribute('aria-disabled')
  })

  it.each([
    ['', 'Empathique', 'Choisir la valeur à renommer.'],
    ['Empathique', 'empathique', 'Choisir une mécanique différente.'],
    ['Loyal', 'Empathique', 'Aucune occurrence à renommer.'],
  ])('Appliquer inactif, de « %s » vers « %s » : %s', (from, to, reason) => {
    openWindow()
    fireEvent.change(screen.getByTestId('rename-mechanic-from'), { target: { value: from } })
    fireEvent.change(screen.getByTestId('rename-mechanic-to'), { target: { value: to } })
    expectInactive(apply(), reason)
    expect(traitsOf()).toEqual(['Empatique', 'empatique'])
  })

  it('toutes les occurrences en lecture seule : Appliquer le dit', async () => {
    vi.mocked(previewMechanicRename).mockResolvedValue({
      kind: 'trait',
      source: 'Loyal',
      target: 'Empathique',
      total: 1,
      documents: [
        {
          document_id: 'verrou',
          title: 'Scène verrouillée',
          count: 1,
          revision: 2,
          writable: false,
          occurrences: [
            { node_id: 'START', excerpt: 'Non', choice_index: 0, choice_key: 'c0', field: 'trait', path: 'nodes.0.choices.0.traitRequirements.0.trait', value: 'Loyal' },
          ],
        },
      ],
    })
    openWindow({ kind: 'trait', from: 'Loyal' })
    fireEvent.change(screen.getByTestId('rename-mechanic-to'), { target: { value: 'Empathique' } })
    fireEvent.click(screen.getByRole('button', { name: 'Toutes les scènes' }))
    await screen.findByText('Scène verrouillée')
    expectInactive(apply(), 'Toutes les scènes concernées sont en lecture seule.')
    expect(applyMechanicRename).not.toHaveBeenCalled()
  })

  it('toutes les scènes : autres scènes de l’aperçu, lecture seule dite, révisions envoyées', async () => {
    vi.mocked(previewMechanicRename).mockResolvedValue({
      kind: 'trait',
      source: 'Empatique',
      target: 'Empathique',
      total: 2,
      documents: [
        {
          document_id: 'autre',
          title: 'Autre scène',
          count: 1,
          revision: 4,
          writable: true,
          occurrences: [
            { node_id: 'START', excerpt: 'Salut', choice_index: 0, choice_key: 'c0', field: 'trait', path: 'nodes.0.choices.0.traitRequirements.0.trait', value: 'Empatique' },
          ],
        },
        {
          document_id: 'verrou',
          title: 'Scène verrouillée',
          count: 1,
          revision: 2,
          writable: false,
          occurrences: [
            { node_id: 'START', excerpt: 'Non', choice_index: 0, choice_key: 'c0', field: 'trait', path: 'nodes.0.choices.0.traitRequirements.0.trait', value: 'Empatique' },
          ],
        },
      ],
    })
    vi.mocked(applyMechanicRename).mockResolvedValue({
      kind: 'trait',
      source: 'Empatique',
      target: 'Empathique',
      renamed_count: 1,
      renamed_documents: 1,
      results: [
        { document_id: 'autre', title: 'Autre scène', status: 'renamed', count: 1, revision: 5 },
        { document_id: 'verrou', title: 'Scène verrouillée', status: 'forbidden', count: 0, revision: null },
      ],
    })
    openWindow()
    fireEvent.change(screen.getByTestId('rename-mechanic-to'), { target: { value: 'Empathique' } })
    fireEvent.click(screen.getByRole('button', { name: 'Toutes les scènes' }))
    expect(apply()).toBeDisabled()
    await waitFor(() => expect(screen.getByTestId('rename-mechanic-count')).toHaveTextContent('4 OCCURRENCES · 3 SCÈNES'))
    expect(previewMechanicRename).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'trait', from: 'Empatique', to: 'Empathique', exclude_document_id: 'la-dette' }),
    )
    const locked = screen.getAllByTestId('rename-mechanic-group')[2]
    expect(locked).toHaveTextContent('Scène verrouillée')
    expect(locked).toHaveTextContent('lecture seule — non modifiée')

    await act(async () => {
      fireEvent.click(apply())
    })
    expect(applyMechanicRename).toHaveBeenCalledWith(
      expect.objectContaining({ revisions: { autre: 4, verrou: 2 }, exclude_document_id: 'la-dette' }),
    )
    expect(traitsOf()).toEqual(['Empathique', 'Empathique'])
    const summary = screen.getByTestId('rename-mechanic-summary')
    expect(summary).toHaveTextContent('3 occurrences renommées en « Empathique » dans 2 scènes.')
    expect(summary).toHaveTextContent('Lecture seule, non modifiée : Scène verrouillée.')
  })

  it('autre scène ouverte pendant l’enregistrement : rien n’est renommé, ni ici ni ailleurs', async () => {
    const other = { document_id: 'autre', title: 'Autre scène', count: 1, revision: 4, writable: true, occurrences: [] }
    vi.mocked(previewMechanicRename).mockResolvedValue({ kind: 'trait', source: 'Empatique', target: 'Empathique', total: 1, documents: [other] })
    const saveDialogue = useGraphStore.getState().saveDialogue
    useGraphStore.setState({
      pendingVersionOrigins: {},
      hasUnsavedChanges: true,
      saveDialogue: vi.fn(async () => {
        load()
        useGraphStore.getState().incrementLoadSeq()
        useGraphStore.setState({ documentId: 'arrivee', isLoading: false, hasUnsavedChanges: false })
        return {} as never
      }),
    })
    try {
      openWindow()
      fireEvent.change(screen.getByTestId('rename-mechanic-to'), { target: { value: 'Empathique' } })
      fireEvent.click(screen.getByRole('button', { name: 'Toutes les scènes' }))
      await waitFor(() => expect(apply()).toBeEnabled())
      fireEvent.click(apply())
      await waitFor(() => expect(useGraphStore.getState().documentId).toBe('arrivee'))
      await waitFor(() => expect(apply()).toBeEnabled())
      expect(traitsOf()).toEqual(['Empatique', 'empatique'])
      expect(applyMechanicRename).not.toHaveBeenCalled()
      expect(useGraphStore.getState().pendingVersionOrigins).toEqual({})
      expect(screen.queryByTestId('rename-mechanic-summary')).toBeNull()
    } finally {
      useGraphStore.setState({ saveDialogue })
    }
  })

  it('ÉCHAP ferme la fenêtre', () => {
    openWindow()
    fireEvent.keyDown(screen.getByTestId('rename-mechanic-to'), { key: 'Escape' })
    expect(screen.queryByTestId('rename-mechanic-window')).toBeNull()
    expect(useRenameMechanicStore.getState().open).toBe(false)
  })

  it('ouvreur disparu à la fermeture : le focus va à « Actions ▾ », pas à la page', async () => {
    render(
      <>
        <button type="button" data-testid="btn-actions-dropdown">
          Actions
        </button>
        <RenameMechanicHost allowed />
      </>,
    )
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    act(() => useRenameMechanicStore.getState().openRename(null))
    opener.remove()
    fireEvent.keyDown(screen.getByTestId('rename-mechanic-to'), { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('btn-actions-dropdown')).toHaveFocus())
  })

  it('cible de flag refusée : message du renommage, sans les flags du dialogue', () => {
    openWindow(null)
    fireEvent.click(screen.getByRole('button', { name: 'Flag' }))
    const to = screen.getByTestId('rename-mechanic-to')
    fireEvent.change(to, { target: { value: 'ZZZ_INCONNU' } })
    fireEvent.blur(to)
    const alert = within(windowEl()).getByRole('alert')
    expect(alert).toHaveTextContent("« ZZZ_INCONNU » n'est pas au catalogue des flags : renommage refusé.")
    expect(alert).not.toHaveTextContent('flags du dialogue')
  })

  it('non autorisée (invité, lecture seule, téléphone) : rien ne s’ouvre', () => {
    render(<RenameMechanicHost allowed={false} />)
    act(() => useRenameMechanicStore.getState().openRename(null))
    expect(screen.queryByTestId('rename-mechanic-window')).toBeNull()
  })

  it('« Renommer… » d’une valeur hors catalogue présente : fenêtre préremplie', () => {
    render(
      <>
        <RenameMechanicHost allowed />
        <CatalogRefusal kind="trait" value="Empatique" suggestion="Empathique" present onAccept={() => {}} />
      </>,
    )
    fireEvent.click(screen.getByTestId('catalog-refusal-rename'))
    expect(screen.getByTestId('rename-mechanic-from')).toHaveValue('Empatique')
    expect(screen.getByRole('button', { name: 'Trait' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('« Renommer… » absent pour une caractéristique ou une saisie refusée', () => {
    render(
      <>
        <RenameMechanicHost allowed />
        <CatalogRefusal kind="attribute" value="Forse" suggestion={null} present onAccept={() => {}} />
        <CatalogRefusal kind="trait" value="Empatik" suggestion={null} onAccept={() => {}} />
      </>,
    )
    expect(screen.queryByTestId('catalog-refusal-rename')).toBeNull()
  })
})
