/** « Copier la scène », « Dupliquer la scène » : la saisie part d'abord, une copie à la fois. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as documentsAPI from '../api/documents'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { toastManager } from '../store/toastStore'
import { signInAs } from '../testFixtures/accounts'
import { apiRefusal } from '../testFixtures/apiErrors'
import { SCENE_BINDER_QUERY_KEY } from '../utils/sceneBinderQuery'
import { useCopyScene, useCopySceneStore } from './useCopyScene'

vi.mock('../api/documents', () => ({ copyDocument: vi.fn() }))
vi.mock('../store/utils/saveGraphBeforeLeaving', () => ({ saveGraphBeforeLeaving: vi.fn() }))

const COPY = { documentId: 'copie-1', title: 'Le passeur du gué (copie)' }

function setup(url: string) {
  const client = new QueryClient()
  const invalidated = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
  const hook = renderHook(() => ({ copy: useCopyScene(), at: useLocation() }), { wrapper })
  const address = () => `${hook.result.current.at.pathname}${hook.result.current.at.search}`
  return { hook, invalidated, address }
}

let toast: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  useCopySceneStore.setState({ copying: false })
  vi.mocked(saveGraphBeforeLeaving).mockResolvedValue(undefined as never)
  vi.mocked(documentsAPI.copyDocument).mockResolvedValue(COPY)
  toast = vi.spyOn(toastManager, 'show')
  signInAs('writer')
})

const messages = () => toast.mock.calls.map((call: unknown[]) => call[0])

describe('useCopyScene', () => {
  it('enregistre la saisie, copie, relit la liste, puis ouvre la copie dans la vue en cours', async () => {
    const order: string[] = []
    vi.mocked(saveGraphBeforeLeaving).mockImplementation(async () => void order.push('enregistrer') as never)
    vi.mocked(documentsAPI.copyDocument).mockImplementation(async () => {
      order.push('copier')
      return COPY
    })
    const { hook, invalidated, address } = setup('/scene?id=forge&view=script')
    const before = address()
    await act(() => hook.result.current.copy.copyScene('forge.json'))
    expect(order).toEqual(['enregistrer', 'copier'])
    expect(documentsAPI.copyDocument).toHaveBeenCalledWith('forge')
    expect(invalidated).toHaveBeenCalledWith({ queryKey: SCENE_BINDER_QUERY_KEY, refetchType: 'all' })
    expect(address()).not.toBe(before)
    expect(address()).toContain('copie-1')
    expect(messages()).toEqual(['Scène copiée : « Le passeur du gué (copie) ».'])
  })

  it('enregistrement refusé : aucune copie', async () => {
    vi.mocked(saveGraphBeforeLeaving).mockRejectedValue(new Error('hors ligne'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { hook, address } = setup('/scene?id=forge')
    const before = address()
    await act(() => hook.result.current.copy.copyScene('forge'))
    expect(documentsAPI.copyDocument).not.toHaveBeenCalled()
    expect(address()).toBe(before)
    expect(messages()).toEqual(["Copie annulée : la scène n'a pas pu être enregistrée."])
    expect(hook.result.current.copy.copying).toBe(false)
  })

  it('refus du serveur : la cause est dite, on reste où l’on est', async () => {
    vi.mocked(documentsAPI.copyDocument).mockRejectedValue(apiRefusal('Disque plein.', { status: 500 }))
    const { hook, address } = setup('/scene?id=forge')
    const before = address()
    await act(() => hook.result.current.copy.copyScene('forge'))
    expect(address()).toBe(before)
    expect(messages()[0]).toMatch(/^Copie impossible : /)
  })

  it('double clic : une seule copie', async () => {
    let finish = (() => {}) as (copy: typeof COPY) => void
    vi.mocked(documentsAPI.copyDocument).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { hook } = setup('/scene')
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = hook.result.current.copy.copyScene('forge')
      void hook.result.current.copy.copyScene('forge')
    })
    await waitFor(() => expect(hook.result.current.copy.copying).toBe(true))
    await act(async () => {
      finish(COPY)
      await first
    })
    expect(documentsAPI.copyDocument).toHaveBeenCalledTimes(1)
  })
})
