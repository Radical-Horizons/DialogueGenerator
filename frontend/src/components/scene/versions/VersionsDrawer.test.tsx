/**
 * Tiroir Versions (story 20.17, board `Versions`) : liste de la plus ancienne à l'actuelle, diff,
 * restaurer (une version de plus, rien de retiré), lecture seule, versions résumées au-delà de 20,
 * anciennes régénérations sans texte, discussions de la réplique, chargement et échec, ÉCHAP.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useAuthStore } from '../../../store/authStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useEditJournalStore } from '../../../store/editJournalStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useVersionsDrawerStore } from '../../../store/versionsDrawerStore'
import type { EditJournalEntry, JournalVersion } from '../../../types/editJournal'
import { VersionsDrawer } from './VersionsDrawer'

vi.mock('../../../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))

const DOC = 'forgeron.json'
const CURRENT = 'Je répare toute la caravane.'

const v = (id: string, hour: string, text: string, extra: Partial<JournalVersion> = {}): JournalVersion => ({
  id,
  at: new Date(`2026-12-18T${hour}:00`).toISOString(),
  by: 'auteur',
  kind: 'retouchee',
  text,
  ...extra,
})

const VERSIONS: JournalVersion[] = [
  v('g', '11:02', 'Je répare la caravane.', { by: 'llm', kind: 'generee', model: 'gpt-6.2-sol', optionRank: 1, optionCount: 4 }),
  v('r1', '11:05', 'Je répare vite la caravane.'),
  v('rg', '11:20', 'Je répare la carriole.', { by: 'llm', kind: 'regeneree', model: 'gpt-6.2-sol', instruction: 'plus sec' }),
  v('r2', '11:24', CURRENT),
]

function setup(entry: EditJournalEntry | undefined, options: { canEdit?: boolean; status?: 'ready' | 'loading' | 'error'; history?: unknown } = {}) {
  const node: Node = {
    id: 'START',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id: 'START', speaker: 'Grish', title: 'Réussite', line: CURRENT, choices: [], regenerationHistory: options.history },
  }
  useGraphStore.setState({ documentId: DOC, nodes: [node], document: { nodes: [] } as never, canEditDocument: options.canEdit ?? true })
  useEditJournalStore.setState({
    dialogueId: DOC,
    status: options.status ?? 'ready',
    entries: entry ? { START: entry } : {},
    canWrite: options.canEdit ?? true,
  })
  useVersionsDrawerStore.setState({ nodeId: 'START', drawerAllowed: true })
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <VersionsDrawer onClose={onClose} />
    </MemoryRouter>,
  )
  return { onClose }
}

const rows = () => screen.getAllByTestId('versions-row')

describe('VersionsDrawer (story 20.17)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useEditJournalStore.getState().reset()
    useDiscussionStore.getState().reset('forgeron')
    useAuthStore.setState({ isAuthenticated: true, user: { id: 1, username: 'marc', role: 'admin' } as never })
  })

  afterEach(() => {
    cleanup()
    useGraphViewStore.getState().closePromptViewer()
    useEditJournalStore.getState().reset()
    useAuthStore.setState({ isAuthenticated: false, user: null })
  })

  it('liste de la plus ancienne à l’actuelle, en bas ; diff de la précédente à l’actuelle', () => {
    setup({ versions: VERSIONS })
    expect(screen.getByRole('heading', { name: 'Versions de la réplique' })).toBeInTheDocument()
    expect(screen.getByTestId('versions-subline')).toHaveTextContent('GRISH · RÉUSSITE · 4 VERSIONS')
    const list = rows()
    expect(list.map((row) => row.getAttribute('data-version-kind'))).toEqual(['generee', 'retouchee', 'regeneree', 'retouchee'])
    expect(list[0]).toHaveTextContent('Générée')
    expect(within(list[0]).getByTestId('versions-row-meta')).toHaveTextContent('GPT-6.2-SOL · OPTION 1 SUR 4 · 4 MOTS')
    expect(within(list[2]).getByTestId('versions-row-instruction')).toHaveTextContent('consigne « plus sec »')
    expect(list[3]).toHaveTextContent('Version actuelle')
    expect(list[3]).toHaveTextContent('ACTUELLE')
    expect(within(list[3]).getByTestId('versions-row-meta')).toHaveTextContent('RETOUCHÉE À LA MAIN · 5 MOTS')
    expect(list[3]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('versions-diff-title')).toHaveTextContent('DE 11:20 À LA VERSION ACTUELLE')
    expect(screen.getByTestId('versions-restore')).toHaveTextContent('Version en cours')
    expect(screen.getByTestId('versions-restore')).toHaveAttribute('aria-disabled', 'true')
  })

  it('« Voir le prompt » : ouvre la fenêtre ; ÉCHAP est alors à elle, plus au tiroir', () => {
    const { onClose } = setup({ versions: VERSIONS })
    fireEvent.click(screen.getByRole('button', { name: 'Voir le prompt' }))
    expect(useGraphViewStore.getState().promptViewerNodeId).toBe('START')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    act(() => useGraphViewStore.getState().closePromptViewer())
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('jamais générée : « Voir le prompt » désactivé, avec la raison ; invité : absent', () => {
    setup(undefined)
    act(() => useDiscussionStore.getState().setGenerated('forgeron', new Set()))
    expect(screen.getByRole('button', { name: 'Voir le prompt' })).toBeDisabled()
    expect(screen.getByTestId('versions-prompt')).toHaveTextContent('Aucune génération enregistrée')
    act(() => useAuthStore.setState({ user: { id: 2, username: 'invite', role: 'guest' } as never }))
    expect(screen.queryByTestId('versions-prompt')).not.toBeInTheDocument()
  })

  it('restaurer une version : la réplique la reprend, une version « Restaurée » s’ajoute, aucune ne part', () => {
    setup({ versions: VERSIONS })
    fireEvent.click(rows()[1])
    expect(screen.getByTestId('versions-diff-title')).toHaveTextContent('DE 11:05 À LA VERSION ACTUELLE')
    expect(screen.getByTestId('versions-hint')).toHaveTextContent('Restaurer ne supprime rien')
    const undoBefore = useGraphStore.getState().undoStack.length
    act(() => {
      fireEvent.click(screen.getByTestId('versions-restore'))
    })
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Je répare vite la caravane.')
    expect(useGraphStore.getState().undoStack.length).toBe(undoBefore + 1)
    const list = rows()
    expect(list).toHaveLength(5)
    expect(list[4]).toHaveTextContent('Version actuelle')
    expect(within(list[4]).getByTestId('versions-row-meta')).toHaveTextContent('RESTAURÉE DEPUIS 11:05')
  })

  it('lecture seule : tout se lit, pied « LECTURE SEULE » sans bouton', () => {
    setup({ versions: VERSIONS }, { canEdit: false })
    expect(rows()).toHaveLength(4)
    expect(screen.getByTestId('versions-read-only')).toHaveTextContent('LECTURE SEULE')
    expect(screen.queryByTestId('versions-restore')).not.toBeInTheDocument()
  })

  it('au-delà de 20 : « PLUS ANCIENNES · n », dépliables et comparables', () => {
    setup({
      versions: VERSIONS,
      summarized: [
        { at: new Date('2026-12-18T10:00:00').toISOString(), text: 'Très ancienne.' },
        { at: new Date('2026-12-18T10:30:00').toISOString(), text: 'Ancienne.' },
      ],
    })
    const toggle = screen.getByTestId('versions-older-toggle')
    expect(toggle).toHaveTextContent('PLUS ANCIENNES · 2')
    expect(rows()).toHaveLength(4)
    fireEvent.click(toggle)
    expect(rows()).toHaveLength(6)
    fireEvent.click(rows()[0])
    expect(screen.getByTestId('versions-diff-title')).toHaveTextContent('DE 10:00 À LA VERSION ACTUELLE')
  })

  it('anciennes régénérations : « TEXTE NON CONSERVÉ », ni diff ni restauration', () => {
    setup(undefined, { history: [{ timestamp: new Date('2026-12-18T09:00:00').toISOString(), instructions: 'plus court', generationId: 'g1' }] })
    const list = rows()
    expect(list).toHaveLength(2)
    expect(list[0]).toHaveTextContent('Régénérée')
    expect(list[0]).toHaveTextContent('consigne « plus court »')
    expect(within(list[0]).getByTestId('versions-row-meta')).toHaveTextContent('TEXTE NON CONSERVÉ')
    expect(within(list[1]).getByTestId('versions-row-meta')).toHaveTextContent('TEXTE DE LA RÉPLIQUE')
    // Le texte non consigné n'est pas une version : même compte que la pastille.
    expect(screen.getByTestId('versions-subline')).toHaveTextContent('1 VERSION')
    expect(screen.getByTestId('versions-subline')).not.toHaveTextContent('2 VERSIONS')
    fireEvent.click(list[0])
    expect(screen.getByTestId('versions-diff')).toHaveTextContent('n’a pas été conservé')
    expect(screen.getByTestId('versions-restore')).toHaveAttribute('aria-disabled', 'true')
  })

  it('discussions de la réplique : « DISCUSSIONS · n », chaque rangée ouvre la sienne', () => {
    useDiscussionStore.setState({
      discussions: {
        START: [
          { id: 'conv-2', subject: {} as never, title: 'Pourquoi la carriole ?', model_name: 'gpt-6.2-sol', message_count: 4, created_at: '', updated_at: '2026-12-18T10:33:00Z' },
          { id: 'conv-1', subject: {} as never, title: 'Ton', model_name: 'gpt-6.2-sol', message_count: 1, created_at: '', updated_at: '2026-12-18T10:20:00Z' },
        ],
      },
    })
    const open = vi.spyOn(useDiscussionStore.getState(), 'open').mockResolvedValue(undefined)
    setup({ versions: VERSIONS })
    const section = screen.getByTestId('versions-discussions')
    expect(section).toHaveTextContent('DISCUSSIONS · 2')
    const items = within(section).getAllByTestId('versions-discussion')
    expect(items[0]).toHaveTextContent('◆ Pourquoi la carriole ?')
    expect(items[0]).toHaveTextContent('4 MESSAGES · OUVRIR LA DISCUSSION ›')
    fireEvent.click(items[1])
    expect(open).toHaveBeenCalledWith('START', 'writer', 'conv-1')
    expect(useVersionsDrawerStore.getState().nodeId).toBeNull()
    open.mockRestore()
  })

  it('invité : pas de section Discussions', () => {
    useAuthStore.setState({ isAuthenticated: false, user: null })
    useDiscussionStore.setState({
      discussions: { START: [{ id: 'c', subject: {} as never, title: 'T', model_name: 'm', message_count: 1, created_at: '', updated_at: '' }] },
    })
    setup({ versions: VERSIONS })
    expect(screen.queryByTestId('versions-discussions')).not.toBeInTheDocument()
  })

  it('chargement puis échec : messages mono, RÉESSAYER relit le journal', () => {
    setup({ versions: VERSIONS }, { status: 'loading' })
    expect(screen.getByTestId('versions-loading')).toHaveTextContent('CHARGEMENT DES VERSIONS…')
    act(() => useEditJournalStore.setState({ status: 'error' }))
    expect(screen.getByTestId('versions-unavailable')).toHaveTextContent('VERSIONS INDISPONIBLES · RÉESSAYER')
    const retry = vi.spyOn(useEditJournalStore.getState(), 'retry').mockResolvedValue(undefined)
    fireEvent.click(screen.getByTestId('versions-retry'))
    expect(retry).toHaveBeenCalled()
    retry.mockRestore()
  })

  it('ÉCHAP ferme le tiroir', () => {
    const { onClose } = setup({ versions: VERSIONS })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
