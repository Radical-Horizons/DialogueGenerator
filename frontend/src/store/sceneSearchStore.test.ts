/**
 * Recherche des fiches utiles à une scène (story 15.4) : une ligne de la matrice par cas.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as contextAPI from '../api/context'
import { getBudget } from '../api/costs'
import type { SelectContextResponse, SelectedElement } from '../types/sceneSearch'
import { sceneGddSearch } from '../utils/sceneSearch'
import { dropFiche, keepFiche } from '../utils/sceneFicheChoices'
import { addMentionedEntry, type SceneSheet } from '../utils/sceneSheet'
import { useAuthStore } from './authStore'
import { useGraphStore } from './graphStore'
import { useSceneFicheStatusStore } from './sceneFicheStatusStore'
import { useSceneSearchStore } from './sceneSearchStore'

vi.mock('../api/context', () => ({
  selectContext: vi.fn(),
  estimateSelectContext: vi.fn(),
  cancelSelectContext: vi.fn(),
  chosenFichesStatus: vi.fn(),
}))

vi.mock('../api/costs', () => ({ getBudget: vi.fn() }))

const SHEET: SceneSheet = {
  npcs: [{ name: 'Grish', entryId: 'grish' }],
  pc: { name: 'Uresaïr', entryId: 'uresair' },
  place: { name: 'La Forge', entryId: 'forge' },
  linkedEntries: [],
  brief: 'Un Moribandon propose de réparer.',
  tones: ['Grave'],
}

const element = (patch: Partial<SelectedElement> = {}): SelectedElement => ({
  id: 'mori',
  mode: 'excerpt',
  section_filters: { include: ['sections.valeurs'], exclude: [], reason: null },
  justification: { reason: 'mentioned_explicitly', proof: 'Un Moribandon' },
  sections: [{ path: 'sections.valeurs', title: 'Valeurs', added: true }],
  sections_chosen: true,
  ...patch,
})

function response(patch: Partial<SelectContextResponse> = {}): SelectContextResponse {
  const chosen = element()
  return {
    selected_elements: {
      species: { Moribandons: { ...chosen, justification: { ...chosen.justification, search_trace: ['search'] } } },
    },
    trace: { fallback_reason: null },
    cost_eur: 0.012,
    ...patch,
  }
}

function openScene(id = 'forgeron.json', scene: SceneSheet | null = SHEET) {
  const node: Node = { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', line: 'Ah.' } }
  useGraphStore.setState({
    documentId: id,
    document: { title: 'Le forgeron', nodes: [{ id: 'START', line: 'Ah.' }] },
    nodes: [node],
    edges: [],
    scene: scene as never,
    canEditDocument: true,
    isLoading: false,
  })
}

/** Réponse du serveur tenue en main par le test. */
function deferred() {
  let resolve!: (value: SelectContextResponse) => void
  let reject!: (reason: unknown) => void
  vi.mocked(contextAPI.selectContext).mockReturnValueOnce(
    new Promise((ok, ko) => {
      resolve = ok
      reject = ko
    }),
  )
  return { resolve, reject }
}

const kept = () => sceneGddSearch(useGraphStore.getState().scene as SceneSheet | null)
const state = () => useSceneSearchStore.getState()
const KEY = 'forgeron.json'

describe('sceneSearchStore (story 15.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(contextAPI.cancelSelectContext).mockResolvedValue(undefined)
    useSceneSearchStore.setState({ runs: {}, failures: {}, received: {}, maxCostEur: null })
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ user: { id: 'w', username: 'a', role: 'writer', is_active: true }, isAuthenticated: true })
    openScene()
  })

  it('réussite : gardée dans la fiche avec heure, coût et point de départ, sans la trace des outils', async () => {
    vi.mocked(contextAPI.selectContext).mockResolvedValue(response())
    await state().start()

    expect(kept()).toEqual({
      elements: { species: { Moribandons: element() } },
      searchedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      costEur: 0.012,
      start: {
        npcs: SHEET.npcs,
        pc: SHEET.pc,
        place: SHEET.place,
        tones: ['Grave'],
        brief: SHEET.brief,
      },
    })
    expect(state().runs).toEqual({})
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
  })

  it('une nouvelle recherche remplace l’ancienne ; effacer retire la clé de la fiche', async () => {
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response())
    await state().start()
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response({ selected_elements: {}, cost_eur: 0.02 }))
    await state().start()
    expect(kept()).toMatchObject({ elements: {}, costEur: 0.02 })

    state().erase()
    expect(useGraphStore.getState().scene).toEqual(SHEET)
    expect(contextAPI.selectContext).toHaveBeenCalledTimes(2)
  })

  it('écartée pendant la recherche : retirée à la pose ; la gardée garde ses sections', async () => {
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response({
      selected_elements: {
        species: { Moribandons: element() },
        communities: { Artisans: element({ id: 'arti' }), Kurgarru: element({ id: 'kur' }) },
      },
    }))
    await state().start()
    const pending = deferred()
    const running = state().start()
    const { updateScene } = useGraphStore.getState()
    updateScene((sheet) => dropFiche(sheet, 'arti'))
    updateScene((sheet) => keepFiche(sheet, 'mori'))
    pending.resolve(response({
      selected_elements: {
        species: { Moribandons: element({ sections: [] }) },
        communities: { Artisans: element({ id: 'arti' }) },
      },
    }))
    await running

    const scene = useGraphStore.getState().scene as SceneSheet
    expect(kept()).toMatchObject({ elements: {}, changes: { added: [], removed: ['Kurgarru'] } })
    expect(scene.gddKept?.species.Moribandons.sections).toEqual(element().sections)
    expect(Object.keys(scene.gddDropped?.communities ?? {})).toEqual(['Artisans'])

    // Écartée puis ajoutée à la main : la relance l'impose sans l'exclure.
    updateScene((sheet) => addMentionedEntry(sheet, 'communities', 'Artisans', 'arti'))
    expect(useGraphStore.getState().scene).not.toHaveProperty('gddDropped')
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response())
    await state().start()
    const request = vi.mocked(contextAPI.selectContext).mock.lastCall?.[0]
    expect(request?.hints).toMatchObject({ communities: ['Artisans'], species: ['mori'] })
    expect(request).not.toHaveProperty('exclude')
  })

  it('une seule recherche à la fois par scène', async () => {
    const pending = deferred()
    const first = state().start()
    await state().start()
    expect(contextAPI.selectContext).toHaveBeenCalledTimes(1)
    pending.resolve(response())
    await first
  })

  it('interrompre : le serveur est prévenu par le nom de la recherche, le résultat tardif est ignoré', async () => {
    const pending = deferred()
    const running = state().start()
    const { search_id: searchId, dialogue_id: dialogueId } = vi.mocked(contextAPI.selectContext).mock.calls[0][0]
    expect(dialogueId).toBe(KEY)
    state().interrupt()

    expect(contextAPI.cancelSelectContext).toHaveBeenCalledWith(searchId)
    expect(state().runs).toEqual({})
    pending.resolve(response())
    await running
    expect(kept()).toBeNull()
    expect(state().failures).toEqual({})
  })

  it('relance : une gardée introuvable n’est plus imposée et quitte les gardées ; les autres restent', async () => {
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response())
    await state().start()
    const keptAlone = { species: { Moribandons: element(), Autre: element({ id: 'autre' }) } }
    useGraphStore.getState().updateScene((sheet) => ({ ...sheet, gddKept: keptAlone, gddFull: ['mori'] }))
    vi.mocked(contextAPI.chosenFichesStatus).mockResolvedValue({ missing: { species: ['mori'] }, sections_gone: {} })
    await useSceneFicheStatusStore.getState().check()

    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response({ selected_elements: {} }))
    await state().start()
    const request = vi.mocked(contextAPI.selectContext).mock.lastCall![0]
    expect(request.hints.species).toEqual(['autre'])
    expect(request).not.toHaveProperty('exclude')
    const scene = useGraphStore.getState().scene as SceneSheet
    expect(scene.gddKept).toEqual({ species: { Autre: element({ id: 'autre' }) } })
    expect(scene).not.toHaveProperty('gddFull')
    expect(scene).not.toHaveProperty('gddDropped')
  })

  it('autre scène ouverte à l’arrivée : elle reste intacte, la pose attend le retour', async () => {
    const pending = deferred()
    const running = state().start()
    openScene('autre.json', { ...SHEET, brief: 'Autre.' })
    pending.resolve(response())
    await running

    expect(kept()).toBeNull()
    state().poseReceived('autre.json')
    expect(kept()).toBeNull()

    openScene()
    state().poseReceived(KEY)
    expect(kept()?.elements).toHaveProperty('species.Moribandons')
    expect(state().received).toEqual({})
  })

  it('scène en chargement à l’arrivée : rien ne s’écrit dans le graphe quitté', async () => {
    const pending = deferred()
    const running = state().start()
    useGraphStore.setState({ isLoading: true })
    pending.resolve(response())
    await running
    expect(kept()).toBeNull()
    expect(state().received).toHaveProperty([KEY])
  })

  it.each([
    ['time_limit', 'La recherche a dépassé les 2 minutes permises.', true],
    ['llm_error', 'Le modèle de recherche n’a pas répondu correctement.', true],
    ['tools_unsupported', 'Aucun modèle n’est disponible pour la recherche.', false],
  ] as const)('repli %s : cause en français, contexte d’avant', async (reason, message, retry) => {
    vi.mocked(contextAPI.selectContext).mockResolvedValue(response({ trace: { fallback_reason: reason } }))
    await state().start()
    expect(state().failures[KEY]).toEqual({ kind: 'failed', message, retry })
    expect(useGraphStore.getState().scene).toEqual(SHEET)
  })

  it('réseau coupé : cause, « Réessayer », et le serveur est prié d’arrêter', async () => {
    vi.mocked(contextAPI.selectContext).mockRejectedValue(new Error('Network Error'))
    await state().start()
    expect(state().failures[KEY]).toMatchObject({ kind: 'failed', retry: true })
    expect(contextAPI.cancelSelectContext).toHaveBeenCalledTimes(1)
  })

  it('budget mensuel atteint : avis de budget avec le plafond', async () => {
    vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 20, percentage: 100, remaining: 0 })
    vi.mocked(contextAPI.selectContext).mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'x' } } },
    })
    await state().start()
    expect(state().failures[KEY]).toEqual({ kind: 'budget', quota: 20 })
    expect(contextAPI.cancelSelectContext).not.toHaveBeenCalled()
  })

  it('échec après une recherche gardée : elle reste', async () => {
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response())
    await state().start()
    const before = kept()
    vi.mocked(contextAPI.selectContext).mockResolvedValueOnce(response({ trace: { fallback_reason: 'time_limit' } }))
    await state().start()
    expect(kept()).toEqual(before)
  })

  it('invité, lecture seule, ni brief ni réplique : aucun appel', async () => {
    useGraphStore.setState({ canEditDocument: false })
    await state().start()
    useGraphStore.setState({ canEditDocument: true })
    useAuthStore.setState({ user: { id: 'g', username: 'g', role: 'guest', is_active: true } })
    await state().start()
    useAuthStore.setState({ user: { id: 'w', username: 'a', role: 'writer', is_active: true } })
    useGraphStore.setState({ document: { title: 'Vide', nodes: [] }, scene: { ...SHEET, brief: ' ' } as never })
    await state().start()
    expect(contextAPI.selectContext).not.toHaveBeenCalled()
  })

  it('coût au plus : lu une fois, absent si le serveur ne répond pas', async () => {
    vi.mocked(contextAPI.estimateSelectContext).mockRejectedValueOnce(new Error('x'))
    await state().loadEstimate()
    expect(state().maxCostEur).toBeNull()
    vi.mocked(contextAPI.estimateSelectContext).mockResolvedValue({ max_cost_eur: 0.039 })
    await state().loadEstimate()
    await state().loadEstimate()
    expect(state().maxCostEur).toBe(0.039)
    expect(contextAPI.estimateSelectContext).toHaveBeenCalledTimes(2)
  })
})
