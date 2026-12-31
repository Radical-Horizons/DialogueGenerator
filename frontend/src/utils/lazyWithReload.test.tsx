/** Import différé raté : une seule page neuve, texte gardé d'abord, jamais hors ligne. */
import { Suspense, type ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DrawerErrorBoundary, ViewErrorBoundary, AppErrorBoundary } from '../components/shared/AppErrorBoundary'
import { toastManager } from '../store/toastStore'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { keepLot } from '../store/keptSelectionLot'
import { useRewriteStore } from '../store/rewriteStore'
import { useSceneReviewStore } from '../store/sceneReviewStore'
import { useSceneSearchStore } from '../store/sceneSearchStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { useJournalAvailability } from './graphJournal'
import { lazyPage, lazyWithReload } from './lazyWithReload'
import { logger } from './logging'

vi.mock('../store/utils/saveGraphBeforeLeaving', () => ({ saveGraphBeforeLeaving: vi.fn() }))

const reload = vi.fn()
const missing = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
const Panel = () => <p>panneau</p>
const KEY = `dialogueGenerator.chunkReload.${__APP_VERSION__}.panneau`

let online = true
const setServer = (reachable: boolean) =>
  vi.stubGlobal('fetch', vi.fn(() => (reachable ? Promise.resolve(new Response()) : Promise.reject(new TypeError('réseau')))))

/** La page neuve : même stockage, mais module relu (`React.lazy` neuf). */
const view = (load: () => Promise<typeof Panel>) => {
  const Part = lazyWithReload('panneau', load, <p>attente</p>)
  return render(
    <ViewErrorBoundary title="La vue s'est arrêtée">
      <Part />
    </ViewErrorBoundary>,
  )
}

beforeEach(() => {
  online = true
  reload.mockReset()
  sessionStorage.clear()
  setServer(true)
  vi.stubGlobal('location', { ...window.location, href: 'http://vitest.invalid/', reload })
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(logger, 'error').mockImplementation(() => undefined)
  vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
  vi.mocked(saveGraphBeforeLeaving).mockReset().mockResolvedValue(undefined)
  useGraphStore.setState({ hasUnsavedChanges: false, isGenerating: false })
  useBatchNodeGenerationJobStore.setState({ jobId: null, isPolling: false, status: null, report: null, pendingApplyReport: null })
  useWriteSlotStore.setState({ instructions: {} })
  useSceneSearchStore.setState({ runs: {}, received: {} })
  useRewriteStore.setState({ active: null })
  useSceneReviewStore.setState({ status: 'idle', notes: [] })
  useJournalAvailability.setState({ available: true })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('morceau introuvable, en ligne', () => {
  it('attend l’enregistrement, recharge une fois, puis affiche l’erreur ; Réessayer recharge la page', async () => {
    let saved = () => {}
    vi.mocked(saveGraphBeforeLeaving).mockReturnValue(new Promise((resolve) => (saved = () => resolve(undefined))))
    const first = view(missing)
    await waitFor(() => expect(saveGraphBeforeLeaving).toHaveBeenCalledOnce())
    expect(reload).not.toHaveBeenCalled()
    await act(async () => saved())
    expect(reload).toHaveBeenCalledOnce()
    // Pas d'écran d'erreur avant la page neuve.
    expect(screen.getByText('attente')).toBeInTheDocument()
    first.unmount()

    vi.mocked(saveGraphBeforeLeaving).mockResolvedValue(undefined)
    view(missing)
    expect(await screen.findByRole('alert')).toHaveTextContent("Cette vue n'a pas pu être chargée")
    expect(reload).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2))
  })

  it('un morceau enfin chargé redonne droit à un rechargement', async () => {
    sessionStorage.setItem(KEY, '1')
    view(() => Promise.resolve(Panel))
    expect(await screen.findByText('panneau')).toBeInTheDocument()
    expect(sessionStorage.getItem(KEY)).toBeNull()
  })

  it.each([
    [
      'saisie ni enregistrée ni copiable',
      () => {
        useGraphStore.setState({ hasUnsavedChanges: true })
        useJournalAvailability.setState({ available: false })
      },
    ],
    ['recherche de fiches en cours', () => useSceneSearchStore.setState({ runs: { plis: { searchId: 's', startedAt: 0 } } })],
    ['fiches reçues, pas encore posées', () => useSceneSearchStore.setState({ received: { plis: {} as never } })],
    ['réécriture en cours', () => useRewriteStore.setState({ active: { status: 'loading' } as never })],
    ['réécriture proposée', () => useRewriteStore.setState({ active: { status: 'proposal' } as never })],
    ['relecture en cours', () => useSceneReviewStore.setState({ status: 'loading' })],
    ['petit lot de sélection, écrit réplique par réplique', () => useGraphStore.setState({ isGenerating: true })],
    [
      'lot de sélection que ce navigateur refuse de garder',
      () => useBatchNodeGenerationJobStore.setState({ jobId: 'lot', isPolling: true }),
    ],
    [
      'rapport de lot arrivé, gardé sans son texte',
      () => {
        keepLot({ jobId: 'lot', dialogue: { documentId: 'plis', label: 'plis' }, choiceKeys: {}, contexts: {} })
        useBatchNodeGenerationJobStore.setState({ jobId: 'lot', pendingApplyReport: { items: [] } as never })
      },
    ],
    ['notes de relecture', () => useSceneReviewStore.setState({ status: 'done', notes: [{ id: 'n' } as never] })],
  ])('ne recharge pas seul : %s', async (_case, arrange) => {
    arrange()
    view(missing)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(saveGraphBeforeLeaving).toHaveBeenCalledTimes(3))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('consigne tapée : gardée pour la page neuve, elle ne retient pas le rechargement', async () => {
    act(() => useWriteSlotStore.getState().setInstructions('plis|a|0|', 'plus sec'))
    view(missing)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    vi.resetModules()
    const { useWriteSlotStore: afterReload } = await import('../store/writeSlotStore')
    expect(afterReload.getState().instructions).toEqual({ 'plis|a|0|': 'plus sec' })
  })

  it('lot de sélection en cours : la page neuve en reprend le suivi, il ne retient pas le rechargement', async () => {
    keepLot({ jobId: 'lot', dialogue: { documentId: 'plis', label: 'plis' }, choiceKeys: {}, contexts: {} })
    useBatchNodeGenerationJobStore.setState({ jobId: 'lot', isPolling: true })
    view(missing)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it('consigne que ce navigateur refuse de garder : pas de rechargement', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.includes('writeSlotInstructions')) throw new DOMException('plein', 'QuotaExceededError')
      Object.defineProperty(this, key, { value, configurable: true, enumerable: true, writable: true })
    })
    act(() => useWriteSlotStore.getState().setInstructions('plis|a|0|', 'plus sec'))
    view(missing)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('stockage de session refusé : ni plantage ni rechargement sans fin', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('refusé', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('refusé', 'SecurityError')
    })
    view(missing)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
    view(() => Promise.resolve(Panel))
    expect(await screen.findByText('panneau')).toBeInTheDocument()
  })
})

describe('morceau introuvable, sans serveur', () => {
  it.each([
    ['hors ligne', () => (online = false)],
    ['réseau sans accès au serveur', () => setServer(false)],
  ])('%s : jamais de rechargement, Réessayer retente sur place', async (_case, cut) => {
    cut()
    const load = vi.fn<() => Promise<typeof Panel>>(missing)
    view(load)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    load.mockResolvedValue(Panel)
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('panneau')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('un tiroir se referme en le disant, et se rouvre une fois le réseau revenu', async () => {
    online = false
    const show = vi.spyOn(toastManager, 'show').mockReturnValue('toast')
    const load = vi.fn<() => Promise<typeof Panel>>(missing)
    const Part = lazyWithReload('panneau', load, null)
    const onClose = vi.fn()
    const drawer = (
      <DrawerErrorBoundary onClose={onClose}>
        <Part />
      </DrawerErrorBoundary>
    )
    const opened = render(drawer)
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(show).toHaveBeenCalledWith(expect.stringContaining("n'a pas pu être téléchargé"), 'error')
    opened.unmount()
    online = true
    load.mockResolvedValue(Panel)
    render(drawer)
    expect(await screen.findByText('panneau')).toBeInTheDocument()
  })

  it('un écran : message à la racine, avec la sortie vers l’Accueil', async () => {
    online = false
    const Page = lazyPage('panneau', missing as () => Promise<typeof Panel>)
    render(
      <AppErrorBoundary>
        <Suspense fallback={<p>attente</p>}>
          <Page />
        </Suspense>
      </AppErrorBoundary>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Cet écran n'a pas pu être chargé")
    expect(screen.getByRole('link', { name: 'Toutes les scènes' })).toHaveAttribute('href', '/scene')
  })

  it('« Précédent » sort d’un écran introuvable et rend la page quittée', async () => {
    online = false
    const Page = lazyPage('panneau', missing as () => Promise<typeof Panel>)
    const at = (address: string, page: ReactNode) => (
      <AppErrorBoundary resetKey={address}>
        <Suspense fallback={<p>attente</p>}>{page}</Suspense>
      </AppErrorBoundary>
    )
    const { rerender } = render(at('scene', <p>scène</p>))
    rerender(at('reglages', <Page />))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    rerender(at('scene', <p>scène</p>))
    expect(screen.getByText('scène')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('téléchargement d’avance', () => {
  it('ouvre sans attente ; un échec se tait', async () => {
    const Ready = lazyWithReload('panneau', () => Promise.resolve(Panel), <p>attente</p>)
    await Ready.preload()
    render(<Ready />)
    expect(screen.getByText('panneau')).toBeInTheDocument()

    await lazyWithReload('autre', missing as () => Promise<typeof Panel>, null).preload()
    expect(reload).not.toHaveBeenCalled()
  })

  it('terminé pendant que la vue est ouverte, il ne la démonte pas', async () => {
    const Part = lazyWithReload('panneau', () => Promise.resolve(Panel), <p>attente</p>)
    const { rerender } = render(<Part />)
    await screen.findByText('panneau')
    await Part.preload()
    const shown = screen.getByText('panneau')
    rerender(<Part />)
    expect(screen.getByText('panneau')).toBe(shown)
  })
})
