/** Réglages › Sauvegardes (story 10.3, R4) : ce que l'auteur voit et déclenche. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../api/sceneBackups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/sceneBackups')>()),
  getSceneBackups: vi.fn(),
  createSceneBackup: vi.fn(),
  getArchivedScenes: vi.fn(),
  downloadSceneArchive: vi.fn(),
  recoverArchivedScene: vi.fn(),
}))
vi.mock('../../utils/downloadBlob', () => ({ triggerBlobDownload: vi.fn() }))

import {
  createSceneBackup,
  downloadSceneArchive,
  getArchivedScenes,
  getSceneBackups,
  recoverArchivedScene,
  type ArchivedScene,
  type SceneArchive,
  type SceneBackups,
} from '../../api/sceneBackups'
import { useAuthStore } from '../../store/authStore'
import { triggerBlobDownload } from '../../utils/downloadBlob'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'
import { BackupsSettings } from './BackupsSettings'

const archive = (id: string, over: Partial<SceneArchive> = {}): SceneArchive => ({
  id,
  created_at: '2026-12-24T03:00:00Z',
  size_bytes: 412 * 1024,
  readable: true,
  scene_count: 35,
  unreadable_scene_count: 0,
  has_author_data: true,
  kept_as: 'daily',
  ...over,
})

const backups = (over: Partial<SceneBackups> = {}): SceneBackups => ({
  archives: [archive('a1')],
  late: false,
  late_days: 0,
  failure: null,
  running: false,
  remote: { status: 'off', at: null, reason: null },
  ...over,
})

const SCENES: ArchivedScene[] = [
  { document_id: 'forgeron', title: 'Le forgeron', reply_count: 19, version_count: 6, readable: true, updated_at: '', on_server: false },
  { document_id: 'plis', title: 'Les plis d’ossements', reply_count: 11, version_count: 2, readable: true, updated_at: '', on_server: true },
  { document_id: 'casse', title: 'casse', reply_count: 0, version_count: 0, readable: false, updated_at: '', on_server: true },
]

const homeListing = vi.fn(async () => [])

/** Ce que l'Accueil lit : doit se relire après une récupération. */
function HomeListing() {
  useQuery({ queryKey: SCENE_BINDER_QUERY_KEY, queryFn: homeListing })
  return null
}

function renderSection(stacked = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomeListing />
        <BackupsSettings stacked={stacked} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const refusal = (message: string) =>
  Object.assign(new Error(message), { response: { data: { error: { code: 'X', message } } } })

const signIn = (role: 'admin' | 'writer') =>
  useAuthStore.setState({ user: { id: 'u', username: 'marc', role, is_active: true } as never, isAuthenticated: true })

afterEach(() => useAuthStore.setState({ user: null, isAuthenticated: false }))

beforeEach(() => {
  vi.clearAllMocks()
  signIn('admin')
  vi.mocked(getSceneBackups).mockResolvedValue(backups())
  vi.mocked(getArchivedScenes).mockResolvedValue(SCENES)
})

async function openScenes() {
  await userEvent.click(await screen.findByRole('button', { name: /Récupérer une scène/ }))
  return screen.findByTestId('backup-scene-forgeron')
}

describe('BackupsSettings', () => {
  it('sans archive : alerte, aucune liste, envoi pas encore réglé', async () => {
    vi.mocked(getSceneBackups).mockResolvedValue(backups({ archives: [], late: true, late_days: null }))
    renderSection()
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucune sauvegarde')
    expect(screen.getByText('Aucune archive.')).toBeInTheDocument()
    expect(screen.getByTestId('backups-server')).toHaveTextContent('AUCUNE ARCHIVE')
    expect(screen.getByTestId('backups-remote')).toHaveTextContent('PAS ENCORE RÉGLÉE')
  })

  it('« Sauvegarder maintenant » : occupé, puis la liste et l’envoi se suivent sans rechargement', async () => {
    let finish: (value: SceneArchive) => void = () => {}
    vi.mocked(createSceneBackup).mockReturnValue(new Promise((resolve) => { finish = resolve }))
    renderSection()
    await userEvent.click(await screen.findByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(screen.getByRole('button', { name: 'Sauvegarde…' })).toBeDisabled()
    expect(screen.getByTestId('backups-server')).toHaveTextContent('L’écriture continue normalement.')

    const two = [archive('a2'), archive('a1')]
    vi.mocked(getSceneBackups)
      .mockResolvedValueOnce(backups({ archives: two, remote: { status: 'sending', at: null, reason: null } }))
      .mockResolvedValue(backups({ archives: two, remote: { status: 'sent', at: '2026-12-24T03:01:00Z', reason: null } }))
    finish(archive('a2'))
    expect(await screen.findByText('ARCHIVES · 2')).toBeInTheDocument()
    expect(screen.getByTestId('backups-remote')).toHaveTextContent('ENVOI EN COURS…')
    await waitFor(() => expect(screen.getByTestId('backups-remote')).toHaveTextContent(/ENVOYÉE/), { timeout: 4000 })
  })

  it('échec : le message du serveur, et le bouton revient', async () => {
    vi.mocked(createSceneBackup).mockRejectedValue(refusal('Sauvegarde impossible : disque du serveur plein.'))
    renderSection()
    await userEvent.click(await screen.findByRole('button', { name: 'Sauvegarder maintenant' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('disque du serveur plein')
    expect(screen.getByRole('button', { name: 'Sauvegarder maintenant' })).toBeEnabled()
  })

  it('récupère une scène absente : l’Accueil se relit, la scène s’ouvre', async () => {
    vi.mocked(recoverArchivedScene).mockResolvedValue({
      outcome: 'recreated',
      version_name: 'Sauvegarde du 24 décembre 2026',
      owner_kept: true,
      can_open: true,
    })
    renderSection()
    const row = await openScenes()
    expect(row).toHaveTextContent('ABSENTE DU SERVEUR')
    expect(homeListing).toHaveBeenCalledTimes(1)
    await userEvent.click(within(row).getByRole('button', { name: /Récupérer la scène/ }))

    await waitFor(() => expect(row).toHaveTextContent('REVENUE À L’ACCUEIL DE SON PROPRIÉTAIRE'))
    expect(recoverArchivedScene).toHaveBeenCalledWith('a1', 'forgeron')
    expect(within(row).getByRole('link', { name: /Ouvrir la scène/ })).toHaveAttribute(
      'href',
      '/scene?scene=forgeron&vue=script',
    )
    await waitFor(() => expect(homeListing).toHaveBeenCalledTimes(2))
  })

  it('scène présente : ajoute une version ; illisible et présente : aucun bouton', async () => {
    vi.mocked(recoverArchivedScene).mockResolvedValue({
      outcome: 'version_added',
      version_name: 'Sauvegarde du 24 décembre 2026',
      owner_kept: true,
      can_open: false,
    })
    renderSection()
    await openScenes()
    const row = screen.getByTestId('backup-scene-plis')
    await userEvent.click(within(row).getByRole('button', { name: /Ajouter à ses versions/ }))
    await waitFor(() => expect(row).toHaveTextContent('« SAUVEGARDE DU 24 DÉCEMBRE 2026 » DANS SES VERSIONS'))
    // Pas de droit de lecture : rien à ouvrir.
    expect(within(row).queryByRole('link')).toBeNull()
    expect(within(screen.getByTestId('backup-scene-casse')).queryByRole('button')).toBeNull()
  })

  it('récupération refusée : le message reste sur la ligne, à réessayer', async () => {
    vi.mocked(recoverArchivedScene).mockRejectedValue(refusal('Archive ou scène non trouvé'))
    renderSection()
    const row = await openScenes()
    await userEvent.click(within(row).getByRole('button'))
    expect(await within(row).findByRole('alert')).toHaveTextContent('non trouvé')
    expect(within(row).getByRole('button', { name: /Récupérer la scène/ })).toBeEnabled()
  })

  it('cherche une scène dans l’archive', async () => {
    renderSection()
    await openScenes()
    const search = screen.getByRole('searchbox', { name: "Chercher une scène dans l'archive" })
    await userEvent.type(search, 'plis')
    expect(screen.queryByTestId('backup-scene-forgeron')).toBeNull()
    expect(screen.getByTestId('backup-scene-plis')).toBeInTheDocument()
    await userEvent.type(search, 'zzz')
    expect(screen.getByText('Aucune scène à ce titre dans cette archive.')).toBeInTheDocument()
  })

  it('archive illisible : signalée, elle reste sur le serveur', async () => {
    vi.mocked(getSceneBackups).mockResolvedValue(
      backups({ archives: [archive('ok'), archive('abimee', { readable: false, scene_count: null, kept_as: null })] }),
    )
    renderSection()
    const row = await screen.findByTestId('backup-archive-abimee')
    expect(row).toHaveTextContent('ARCHIVE ILLISIBLE')
    // Le serveur ne peut pas en retirer les comptes : il ne la donne pas.
    expect(within(row).queryAllByRole('button')).toEqual([])
    expect(within(screen.getByTestId('backup-archive-ok')).getByRole('button', { name: /Récupérer/ })).toBeEnabled()
  })

  it('archive lisible : se télécharge sous son nom', async () => {
    vi.mocked(downloadSceneArchive).mockResolvedValue(new Blob(['PK']))
    renderSection()
    await userEvent.click(await screen.findByRole('button', { name: /Télécharger/ }))
    await waitFor(() =>
      expect(triggerBlobDownload).toHaveBeenCalledWith(expect.objectContaining({ filename: 'a1.zip' })),
    )
  })

  it('auteur sans administration : récupère une scène, sans télécharger celles des autres', async () => {
    signIn('writer')
    renderSection()
    const row = await screen.findByTestId('backup-archive-a1')
    expect(within(row).getAllByRole('button').map((button) => button.textContent)).toEqual([
      expect.stringContaining('Récupérer une scène'),
    ])
  })

  it('au téléphone, chaque cible fait 44 px', async () => {
    renderSection(true)
    await openScenes()
    for (const target of [...screen.getAllByRole('button'), screen.getByRole('searchbox')]) {
      const size = parseFloat(target.style.minHeight || target.style.height)
      expect(size).toBeGreaterThanOrEqual(44)
    }
  })

  it('liste injoignable : le dit et se relit', async () => {
    vi.mocked(getSceneBackups).mockRejectedValueOnce(refusal('Panne'))
    renderSection()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sauvegardes indisponibles : panne.')
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('ARCHIVES · 1')).toBeInTheDocument()
  })
})
