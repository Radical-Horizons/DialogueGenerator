/**
 * Catalogue GDD de la fiche : chargé par la barre, rechargé quand le GDD change.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../testFixtures/AppProviders'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SceneSheetBar } from './SceneSheetBar'
import * as contextAPI from '../../api/context'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { networkFailure } from '../../testFixtures/apiErrors'
import { sceneRefFor } from '../../utils/sceneSheet'

vi.mock('../../api/context', () => ({
  listCharacters: vi.fn(),
  listLocations: vi.fn(),
  listItems: vi.fn(),
  listSpecies: vi.fn(),
  listCommunities: vi.fn(),
}))

vi.mock('../../api/authorProfiles', () => ({
  listAuthorProfilesApi: vi.fn().mockResolvedValue([]),
  listPrebuiltAuthorProfilesApi: vi.fn().mockResolvedValue([]),
}))

const names = (entries: Array<{ name: string }>) => entries.map((entry) => entry.name)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(contextAPI.listCharacters).mockResolvedValue({
    characters: [{ name: 'Korga', data: { notion_page_id: 'page-korga' } }],
    total: 1,
  })
  vi.mocked(contextAPI.listLocations).mockResolvedValue({
    locations: [{ name: 'La Forge', data: { notion_page_id: 'page-forge' } }],
    total: 1,
  })
  vi.mocked(contextAPI.listItems).mockResolvedValue({
    items: [{ name: 'Anneau', data: {} }],
    total: 1,
  })
  vi.mocked(contextAPI.listSpecies).mockResolvedValue({
    species: [{ name: 'Moribandons', data: {} }],
    total: 1,
  })
  vi.mocked(contextAPI.listCommunities).mockResolvedValue({
    communities: [{ name: 'Kurgarru', data: {} }],
    total: 1,
  })
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({ documentId: 'forgeron', document: { title: 'Forgeron' } })
  useSceneCatalogStore.setState({
    characters: [],
    places: [],
    items: [],
    species: [],
    communities: [],
    loadedRevision: null,
    failures: {},
  })
})

describe('SceneSheetBar — catalogue GDD', () => {
  it('charge les deux listes, remplit les sélecteurs et recharge quand le GDD change', async () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    const revision = useGddRevisionStore.getState().revision
    await waitFor(() =>
      expect(useSceneCatalogStore.getState().loadedRevision).toBe(revision),
    )
    expect(contextAPI.listCharacters).toHaveBeenCalledTimes(1)
    expect(contextAPI.listLocations).toHaveBeenCalledTimes(1)
    const loaded = useSceneCatalogStore.getState()
    expect(names(loaded.items)).toEqual(['Anneau'])
    expect(names(loaded.species)).toEqual(['Moribandons'])
    expect(names(loaded.communities)).toEqual(['Kurgarru'])

    // Scène sans réplique : la fiche est déjà dépliée.
    fireEvent.focus(screen.getByTestId('scene-sheet-place'))
    expect(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'La Forge' }),
    ).toBeInTheDocument()
    fireEvent.mouseDown(document.body)

    fireEvent.click(screen.getByRole('button', { name: '+ Personnage' }))
    fireEvent.focus(screen.getByTestId('scene-sheet-add-character'))
    expect(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'Korga' }),
    ).toBeInTheDocument()

    act(() => useGddRevisionStore.getState().bump())

    await waitFor(() =>
      expect(useSceneCatalogStore.getState().loadedRevision).toBe(revision + 1),
    )
    expect(contextAPI.listCharacters).toHaveBeenCalledTimes(2)
    expect(contextAPI.listLocations).toHaveBeenCalledTimes(2)
  })

  it('ne demande que l’index, qui suffit à retrouver une fiche par son alias', async () => {
    vi.mocked(contextAPI.listCharacters).mockResolvedValue({
      characters: [
        {
          name: 'Uresaïr',
          data: {
            Nom: 'Uresaïr',
            notion_page_id: 'page-uresair',
            values: { Alias: "Seigneuresse, l'Exégète" },
          },
        },
      ],
      total: 1,
    })

    await useSceneCatalogStore.getState().load(7)

    for (const list of Object.values(contextAPI)) {
      expect(vi.mocked(list as typeof contextAPI.listCharacters).mock.calls).toEqual([
        [{ fields: 'index' }],
      ])
    }
    const { characters } = useSceneCatalogStore.getState()
    const found = { entryId: 'page-uresair', name: 'Uresaïr' }
    expect(sceneRefFor('uresair', characters)).toEqual(found)
    expect(sceneRefFor('L’Exégète', characters)).toEqual(found)
    expect(sceneRefFor('Seigneuresse Uresaïr', characters)).toEqual(found)
  })

  it('une liste en échec n’emporte pas les autres et tout se relit ensuite', async () => {
    vi.mocked(contextAPI.listSpecies).mockRejectedValue(new Error('indisponible'))

    await useSceneCatalogStore.getState().load(7)

    const partial = useSceneCatalogStore.getState()
    expect(names(partial.characters)).toEqual(['Korga'])
    expect(names(partial.places)).toEqual(['La Forge'])
    expect(names(partial.items)).toEqual(['Anneau'])
    expect(names(partial.communities)).toEqual(['Kurgarru'])
    expect(partial.species).toEqual([])
    expect(partial.loadedRevision).toBeNull()

    await useSceneCatalogStore.getState().load(7)

    expect(contextAPI.listSpecies).toHaveBeenCalledTimes(2)
    expect(contextAPI.listCharacters).toHaveBeenCalledTimes(2)
  })

  it('catégories en échec : un seul message les nomme, « Réessayer » les relit', async () => {
    vi.mocked(contextAPI.listLocations).mockRejectedValueOnce(networkFailure())
    vi.mocked(contextAPI.listItems).mockRejectedValueOnce(networkFailure())
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const notice = await screen.findByTestId('catalog-failure')
    expect(screen.getAllByRole('alert')).toEqual([notice])
    expect(notice).toHaveTextContent('Fiches du GDD non chargées (lieux, objets) : serveur injoignable.')

    fireEvent.click(within(notice).getByRole('button', { name: 'Réessayer' }))
    // Le message garde sa place pendant le réessai.
    expect(screen.getByTestId('catalog-failure')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('catalog-failure')).toBeNull())
    expect(names(useSceneCatalogStore.getState().places)).toEqual(['La Forge'])
  })

  it('GDD changé pendant la lecture : la réponse de l’ancien n’écrit rien', async () => {
    let answerOld!: (value: Awaited<ReturnType<typeof contextAPI.listCharacters>>) => void
    vi.mocked(contextAPI.listCharacters).mockReturnValueOnce(new Promise((resolve) => { answerOld = resolve }))
    const old = useSceneCatalogStore.getState().load(7)
    await useSceneCatalogStore.getState().load(8)

    answerOld({ characters: [{ name: 'Ancien nom', data: {} }], total: 1 })
    await old
    expect(names(useSceneCatalogStore.getState().characters)).toEqual(['Korga'])
    expect(useSceneCatalogStore.getState().loadedRevision).toBe(8)
  })
})
