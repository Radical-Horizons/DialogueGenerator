/** État des fiches choisies d'une scène (story 15.6) : contrôle, réponse dépassée, échec, relectures. */
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as contextAPI from '../api/context'
import { useSceneFicheChecks, useSceneFicheStatus } from '../hooks/useSceneFicheStatus'
import type { ChosenFichesStatusResponse, SelectedElement } from '../types/sceneSearch'
import type { SceneSheet } from '../utils/sceneSheet'
import { useAuthStore } from './authStore'
import { useGraphStore } from './graphStore'
import { useSceneFicheStatusStore } from './sceneFicheStatusStore'

vi.mock('../api/context', () => ({ chosenFichesStatus: vi.fn() }))

const element = (id: string, reason: 'deduction' | 'hint_explicit' = 'deduction'): SelectedElement => ({
  id,
  mode: 'excerpt',
  section_filters: null,
  justification: { reason },
  sections: [],
  sections_chosen: false,
})
const search = (ids: string[], searchedAt = 't1') => ({
  elements: { species: Object.fromEntries(ids.map((id) => [id, element(id)])) },
  searchedAt,
  costEur: 0,
  start: { npcs: [], pc: null, place: null, tones: [], brief: '' },
})
const BARE: SceneSheet = { npcs: [], pc: null, place: null, linkedEntries: [], brief: '' }

function openScene(documentId: string, scene: SceneSheet) {
  useGraphStore.setState({ documentId, nodes: [], edges: [], scene: scene as never, canEditDocument: true, isLoading: false })
}
const missing = (...ids: string[]): ChosenFichesStatusResponse => ({ missing: { species: ids }, sections_gone: {} })
const check = () => useSceneFicheStatusStore.getState().check()
const statuses = () => useSceneFicheStatusStore.getState().statuses
const called = () => vi.mocked(contextAPI.chosenFichesStatus).mock.calls.length

describe('sceneFicheStatusStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue(missing('a-1'))
    useSceneFicheStatusStore.getState().forget()
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ user: { id: 'w', username: 'a', role: 'writer', is_active: true }, isAuthenticated: true })
    openScene('a.json', { ...BARE, gddSearch: search(['a-1']) })
  })

  it('ids comparables ; sans fiche choisie ni gardée, aucun appel', async () => {
    await check()
    expect(statuses()['a.json'].missing).toEqual(new Set(['a1']))
    openScene('a.json', { ...BARE, gddSearch: { ...search([]), elements: { characters: { G: element('g', 'hint_explicit') } } } })
    await check()
    expect(statuses()).toEqual({})
    expect(called()).toBe(1)
  })

  it('réponse d’une autre scène : rangée sous la sienne, jamais montrée ici', async () => {
    let answer!: (value: ChosenFichesStatusResponse) => void
    vi.mocked(contextAPI.chosenFichesStatus).mockReturnValueOnce(new Promise((ok) => { answer = ok }))
    const pending = check()
    openScene('b.json', { ...BARE, gddSearch: search(['a-1']) })
    const { result } = renderHook(() => useSceneFicheStatus())
    await act(async () => {
      answer(missing('a-1'))
      await pending
    })
    expect(result.current.missing.size).toBe(0)
  })

  it('réponse dépassée ignorée ; échec : plus rien n’est dit', async () => {
    let answer!: (value: ChosenFichesStatusResponse) => void
    vi.mocked(contextAPI.chosenFichesStatus).mockReturnValueOnce(new Promise((ok) => { answer = ok }))
    const first = check()
    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValueOnce(missing())
    await check()
    answer(missing('a-1'))
    await first
    expect(statuses()['a.json'].missing.size).toBe(0)

    await check()
    expect(statuses()['a.json'].missing.size).toBe(1)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.mocked(contextAPI.chosenFichesStatus).mockRejectedValueOnce(new Error('réseau'))
    await check()
    expect(statuses()).toEqual({})
    warn.mockRestore()
  })

  it('nouvelle recherche : l’ancien état ne vaut plus ; après « Effacer », il vaut pour les gardées', async () => {
    await check()
    const { result } = renderHook(() => useSceneFicheStatus())
    expect(result.current.missing.size).toBe(1)
    act(() => openScene('a.json', { ...BARE, gddSearch: search(['a-1'], 't2') }))
    expect(result.current.missing.size).toBe(0)
    act(() => openScene('a.json', { ...BARE, gddKept: { species: { A: element('a-1') } } }))
    expect(result.current.missing.size).toBe(1)
  })

  it('relu à l’ouverture, quand les fiches changent et au retour sur l’onglet ; ni au brief ni en COMPLET', async () => {
    const { unmount } = renderHook(() => useSceneFicheChecks())
    await waitFor(() => expect(called()).toBe(1))
    const update = (change: (sheet: SceneSheet) => SceneSheet) => act(() => useGraphStore.getState().updateScene(change))
    update((sheet) => ({ ...sheet, brief: 'Autre.', gddFull: ['a-1'] }))
    expect(called()).toBe(1)
    update((sheet) => ({ ...sheet, gddKept: { species: { B: element('b') } } }))
    expect(called()).toBe(2)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(called()).toBe(3)
    await waitFor(() => expect(statuses()).toHaveProperty(['a.json']))

    unmount()
    expect(statuses()).toEqual({})
    document.dispatchEvent(new Event('visibilitychange'))
    expect(called()).toBe(3)
  })
})
