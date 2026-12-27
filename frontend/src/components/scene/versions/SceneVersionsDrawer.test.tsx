/**
 * Tiroir « Versions de la scène » (story 10.5, board `Versions`, états `scene` à `entree`) : liste,
 * jours, changements, nom (↵, sortie, ÉCHAP), restauration, lecture seule, aucune version, version
 * illisible. Client API espionné.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSceneVersion, listSceneVersions, nameSceneVersion } from '../../../api/sceneVersions'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { restoreSceneVersionInScene } from '../../../store/utils/restoreSceneVersion'
import type { SceneVersionItem } from '../../../types/sceneVersions'
import { SceneVersionsDrawer } from './SceneVersionsDrawer'
import { networkFailure } from '../../../testFixtures/apiErrors'

vi.mock('../../../api/sceneVersions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/sceneVersions')>()),
  listSceneVersions: vi.fn(),
  getSceneVersion: vi.fn(),
  nameSceneVersion: vi.fn(),
}))
vi.mock('../../../store/utils/restoreSceneVersion', () => ({ restoreSceneVersionInScene: vi.fn() }))

const today = (time: string) => new Date(`${new Date().toDateString()} ${time}`).toISOString()
const yesterday = (time: string) => new Date(new Date(today(time)).getTime() - 86_400_000).toISOString()

const VERSIONS: SceneVersionItem[] = [
  { id: 'v3', at: today('00:03'), by: 'marc', origin: 'deletion', name: null, replyCount: 3 },
  { id: 'v2', at: today('00:01'), by: 'marc', origin: 'lot', name: 'Avant la grande coupe', replyCount: 1 },
  { id: 'v1', at: yesterday('10:52'), by: 'marc', origin: 'writing', name: null, replyCount: 1 },
]

const START = { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour, voyageur.', choices: [] }
const CONTENT = {
  version: VERSIONS[0],
  document: {
    schemaVersion: '1.1.0',
    title: 'La dette',
    nodes: [
      { ...START, line: 'Bonjour.' },
      { id: 'N1', title: 'La forge', speaker: 'Grish', line: '*Il crache.* Voilà.', choices: [] },
      { id: 'N2', title: 'Le prix', speaker: 'Grish', line: 'Cent pièces.', choices: [] },
    ],
  },
  scene: null,
  layout: null,
}

function setup(canEdit = true) {
  useGraphStore.setState({
    documentId: 'dette',
    canEditDocument: canEdit,
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: START }],
    edges: [],
    document: { schemaVersion: '1.1.0', title: 'La dette', nodes: [START] } as never,
  })
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SceneVersionsDrawer onClose={onClose} />
    </QueryClientProvider>,
  )
  return { onClose }
}

const rows = () => screen.findAllByTestId('scene-history-row')
const restoreButton = () => screen.getByTestId('scene-history-restore')

describe('SceneVersionsDrawer (story 10.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 1, username: 'marc', role: 'admin' } as never })
    vi.mocked(listSceneVersions).mockResolvedValue({ current: { at: today('00:05'), by: 'marc' }, versions: VERSIONS })
    vi.mocked(getSceneVersion).mockResolvedValue(CONTENT as never)
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({ isAuthenticated: false, user: null })
  })

  it('de la plus récente à la plus ancienne : heure, auteur, origine, répliques, jours', async () => {
    setup()
    const list = await rows()
    expect(screen.getByRole('heading', { name: 'Versions de la scène' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-history-subline')).toHaveTextContent('3 VERSIONS · 1 NOMMÉE')
    expect(list).toHaveLength(4)
    expect(list[0]).toHaveTextContent('Scène actuelle')
    expect(list[0]).toHaveTextContent('MARC · 1 RÉPLIQUE')
    expect(list[1]).toHaveTextContent('Avant une suppression')
    expect(list[1]).toHaveTextContent('MARC · 3 RÉPLIQUES')
    expect(list[1]).toHaveTextContent('00:03')
    expect(list[1]).toHaveAttribute('aria-pressed', 'true')
    expect(list[2]).toHaveTextContent('Avant la grande coupe')
    expect(list[2]).toHaveTextContent('AVANT UN LOT · MARC · 1 RÉPLIQUE')
    expect(screen.getAllByTestId('scene-history-day').map((day) => day.textContent)).toEqual(['AUJOURD’HUI', 'HIER'])
  })

  it('la barre d’un test n’est pas une réplique : même compte que le serveur', async () => {
    setup()
    act(() => {
      const bar = { id: 'test-node-START-choice-0', type: 'testNode', position: { x: 0, y: 0 }, data: { line: 'Forcez la porte.', test: 'Force+Athlétisme:8' } }
      useGraphStore.setState((state) => ({ nodes: [...state.nodes, bar] }))
    })
    expect((await rows())[0]).toHaveTextContent('MARC · 1 RÉPLIQUE')
  })

  it('changements depuis la version ; une réplique modifiée s’ouvre sur le mot à mot', async () => {
    setup()
    expect(await screen.findByTestId('scene-history-diff-title')).toHaveTextContent('CHANGEMENTS DEPUIS 00:03')
    expect(screen.getByTestId('scene-history-summary')).toHaveTextContent('2 RETIRÉES · 1 MODIFIÉE')
    const removed = screen.getByRole('region', { name: 'RETIRÉES · 2' })
    expect(removed).toHaveTextContent('La forgeIl crache. Voilà.')
    const change = within(screen.getByRole('region', { name: 'MODIFIÉE · 1' })).getByTestId('scene-history-change')
    expect(change).toHaveTextContent('RÉPLIQUE')
    expect(change).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByTestId('scene-history-detail')).getByTestId('line-diff')).toHaveTextContent('voyageur')
  })

  it('nommer : ↵ garde le nom, visible dans la liste ; ÉCHAP n’annule que la saisie', async () => {
    vi.mocked(nameSceneVersion).mockResolvedValue({ ...VERSIONS[0], name: 'Fin alternative' })
    const { onClose } = setup()
    await rows()
    fireEvent.click(screen.getByTestId('scene-history-name'))
    expect(screen.getByLabelText('Nom de la version')).toHaveFocus()
    fireEvent.keyDown(screen.getByLabelText('Nom de la version'), { key: 'Escape' })
    expect(screen.queryByLabelText('Nom de la version')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(nameSceneVersion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('scene-history-name'))
    const field = screen.getByLabelText('Nom de la version')
    fireEvent.change(field, { target: { value: ' Fin alternative ' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    await waitFor(async () => expect((await rows())[1]).toHaveTextContent('Fin alternative'))
    expect(nameSceneVersion).toHaveBeenCalledTimes(1)
    expect(nameSceneVersion).toHaveBeenCalledWith('dette', 'v3', 'Fin alternative')
    expect(screen.getByTestId('scene-history-subline')).toHaveTextContent('2 NOMMÉES')
  })

  it('le nom se garde aussi en quittant le champ pour une autre version, sur la bonne version', async () => {
    vi.mocked(nameSceneVersion).mockResolvedValue({ ...VERSIONS[0], name: 'Gardé' })
    setup()
    const list = await rows()
    fireEvent.click(screen.getByTestId('scene-history-name'))
    const field = screen.getByLabelText('Nom de la version')
    fireEvent.change(field, { target: { value: 'Gardé' } })
    fireEvent.blur(field)
    fireEvent.click(list[3])
    await waitFor(() => expect(nameSceneVersion).toHaveBeenCalledWith('dette', 'v3', 'Gardé'))
  })

  it('tiroir fermé pendant la saisie : le nom est gardé', async () => {
    vi.mocked(nameSceneVersion).mockResolvedValue({ ...VERSIONS[0], name: 'Gardé' })
    setup()
    await rows()
    fireEvent.click(screen.getByTestId('scene-history-name'))
    fireEvent.change(screen.getByLabelText('Nom de la version'), { target: { value: 'Gardé' } })
    cleanup()
    expect(nameSceneVersion).toHaveBeenCalledTimes(1)
    expect(nameSceneVersion).toHaveBeenCalledWith('dette', 'v3', 'Gardé')
  })

  it('restaurer : la version choisie, puis le tiroir se ferme ; en échec il le dit et reste', async () => {
    vi.mocked(restoreSceneVersionInScene).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { onClose } = setup()
    await screen.findByTestId('scene-history-diff-title')
    await act(async () => void fireEvent.click(restoreButton()))
    expect(screen.getByTestId('scene-history-error')).toHaveTextContent('Rien n’a été restauré')
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => void fireEvent.click(restoreButton()))
    expect(restoreSceneVersionInScene).toHaveBeenLastCalledWith('dette', CONTENT, 'Version de 00:03 restaurée')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('scène actuelle choisie : rien à comparer ni à restaurer', async () => {
    setup()
    fireEvent.click((await rows())[0])
    expect(screen.getByTestId('scene-history-pick')).toBeInTheDocument()
    fireEvent.click(restoreButton())
    expect(restoreButton()).toHaveAttribute('aria-disabled', 'true')
    expect(restoreSceneVersionInScene).not.toHaveBeenCalled()
  })

  it('lecture seule : liste et changements, ni Nommer ni Restaurer', async () => {
    setup(false)
    expect(await screen.findByTestId('scene-history-diff-title')).toBeInTheDocument()
    expect(screen.getByTestId('scene-history-read-only')).toHaveTextContent('LECTURE SEULE')
    expect(screen.queryByTestId('scene-history-restore')).toBeNull()
    expect(screen.queryByTestId('scene-history-name')).toBeNull()
  })

  it('aucune version', async () => {
    vi.mocked(listSceneVersions).mockResolvedValue({ current: null, versions: [] })
    setup()
    expect(await screen.findByTestId('scene-history-empty')).toHaveTextContent('Aucune version précédente')
    expect(screen.getByTestId('scene-history-subline')).toHaveTextContent('LA DETTE')
    expect(screen.queryByTestId('scene-history-restore')).toBeNull()
  })

  it('version illisible : dite, Restaurer inactif, les autres se lisent', async () => {
    vi.mocked(getSceneVersion).mockImplementation(async (_doc, id) => {
      if (id !== 'v3') return CONTENT as never
      throw { response: { status: 422, data: { error: { code: 'SCENE_VERSION_UNREADABLE' } } } }
    })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('VERSION ILLISIBLE')
    expect(restoreButton()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click((await rows())[2])
    expect(await screen.findByTestId('scene-history-diff-title')).toBeInTheDocument()
    expect(restoreButton()).not.toHaveAttribute('aria-disabled')
  })

  it('liste injoignable : réessayer', async () => {
    vi.mocked(listSceneVersions).mockRejectedValueOnce(networkFailure())
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Versions indisponibles : serveur injoignable.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await rows()).toHaveLength(4)
  })
})
