/**
 * Fenêtres de l'Accueil, morceaux non téléchargés : demandées à l'ouverture seulement, l'Accueil reste
 * affiché pendant l'attente, focus rendu à la fermeture ; introuvables, elles se referment et le disent.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { batchValidateSync, type BatchValidateReport } from '../../../../api/batchValidation'
import { resetSceneHomeStore } from '../../../../store/sceneHomeStore'
import { toastManager } from '../../../../store/toastStore'
import { SceneHome } from '../SceneHome'
import * as homeWindows from './homeWindows'

const idle = vi.hoisted(() => [] as Array<() => void>)
/** Chaque morceau attend qu'on le libère ; `broken` : introuvable, jusqu'à nouvel ordre. */
const chunks = vi.hoisted(() => {
  const waiting = new Map<string, () => void>()
  const broken = new Set<string>()
  return {
    waiting,
    broken,
    gate: async (name: string, load: () => Promise<object>) => {
      const real = (await load()) as Record<string, unknown>
      await new Promise<void>((resolve) => waiting.set(name, resolve))
      const gated = {}
      for (const exported of Object.keys(real)) {
        Object.defineProperty(gated, exported, {
          enumerable: true,
          get: () => {
            if (broken.has(name)) throw new TypeError('Failed to fetch dynamically imported module')
            return real[exported]
          },
        })
      }
      return gated
    },
  }
})

vi.mock('../../../unityDialogues/ExportMenuWindows', (original) => chunks.gate('exports', original))
vi.mock('../../../unityDialogues/BatchValidationModal', (original) => chunks.gate('rapport', original))
vi.mock('../../../unityDialogues/CollectionDialogs', (original) => chunks.gate('collections', original))
vi.mock('../../../../utils/whenIdle', () => ({
  whenIdle: (run: () => void) => {
    idle.push(run)
    return () => undefined
  },
}))
vi.mock('../../../../api/collections', () => ({ listCollections: vi.fn().mockResolvedValue([]) }))
vi.mock('../../../../api/exports', () => ({
  getExportLogs: vi.fn().mockResolvedValue({ entries: [], total_count: 0, success_count: 0, failure_count: 0 }),
}))
vi.mock('../../../../api/batchValidation', () => ({ BATCH_VALIDATE_JOB_MIN: 20, batchValidateSync: vi.fn() }))

const SCENES = ['a', 'b'].map((id) => ({
  filename: `${id}.json`,
  file_path: '',
  size_bytes: 0,
  modified_time: '2026-12-02T09:00:00',
  title: `Scène ${id}`,
  reply_count: 1,
}))

function renderHome(canWrite = true) {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SceneHome
          scenes={SCENES}
          isLoading={false}
          loadFailure={null}
          onRetryLoad={vi.fn()}
          creating={false}
          createError={null}
          onOpenScene={vi.fn()}
          canWrite={canWrite}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  idle.length = 0
  chunks.broken.clear()
  resetSceneHomeStore()
})
afterEach(() => {
  vi.restoreAllMocks()
})

it('chaque fenêtre se télécharge à l’ouverture, sans masquer l’Accueil, et rend le focus', async () => {
  renderHome()
  const collection = screen.getByRole('combobox', { name: 'Collection' })
  const create = (await within(collection).findByRole('option', { name: 'Nouvelle collection…' })) as HTMLOptionElement
  expect([...chunks.waiting.keys()]).toEqual([])

  const exportsButton = screen.getByRole('button', { name: /Exports/ })
  const openings: Array<[chunk: string, opener: HTMLElement, open: () => void, dialog: string]> = [
    [
      'exports',
      exportsButton,
      () => {
        fireEvent.click(exportsButton)
        fireEvent.click(screen.getByRole('menuitem', { name: "Journal d'export" }))
      },
      "Journal d'export",
    ],
    [
      'collections',
      collection,
      () => {
        act(() => collection.focus())
        fireEvent.change(collection, { target: { value: create.value } })
      },
      'Nouvelle collection',
    ],
  ]
  for (const [chunk, opener, open, name] of openings) {
    open()
    await waitFor(() => expect(chunks.waiting.has(chunk), `${chunk} demandé`).toBe(true))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(SCENES.length)
    await act(async () => chunks.waiting.get(chunk)?.())
    const dialog = await screen.findByRole('dialog', { name })
    expect(dialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  }
})

it('fenêtre introuvable pendant une vérification : elle se referme en le disant, le rapport retente', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const toast = vi.spyOn(toastManager, 'show')
  chunks.broken.add('rapport')
  let answer!: (report: BatchValidateReport) => void
  vi.mocked(batchValidateSync).mockReturnValue(new Promise((resolve) => (answer = resolve)))

  renderHome()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner « Scène a »' }))
  fireEvent.click(screen.getByRole('button', { name: "Vérifier l'export Unity" }))
  await waitFor(() => expect(chunks.waiting.has('rapport')).toBe(true))
  await act(async () => chunks.waiting.get('rapport')?.())
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("Ce panneau n'a pas pu être téléchargé"), 'error'),
  )
  expect(screen.getAllByTestId('scene-home-item')).toHaveLength(SCENES.length)

  chunks.broken.clear()
  await act(async () =>
    answer({
      items: [{ document_id: 'a', status: 'valid', issues: [], validated_at: '' }],
      cancelled: false,
      started_at: '',
      finished_at: '',
      valid_count: 1,
      invalid_count: 0,
      skipped_count: 0,
    }),
  )
  expect(await screen.findByTestId('batch-validation-modal')).toHaveTextContent('Scène a — conforme')
})

it('au repos, l’Accueil d’un compte télécharge toutes ses fenêtres ; celui d’un invité, aucune', async () => {
  const parts = Object.entries(homeWindows).filter(([, part]) => 'preload' in part)
  const spies = parts.map(([, part]) =>
    vi.spyOn(part as { preload: () => Promise<void> }, 'preload').mockResolvedValue(undefined),
  )
  renderHome(false)
  expect(idle).toHaveLength(0)
  renderHome()
  expect(spies.some((preload) => preload.mock.calls.length > 0)).toBe(false)
  idle.forEach((run) => run())
  expect(parts.filter((_, index) => spies[index].mock.calls.length === 0).map(([name]) => name)).toEqual([])
  expect(parts.length).toBeGreaterThan(6)
})
