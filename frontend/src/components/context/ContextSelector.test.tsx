import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContextSelector } from './ContextSelector'
import * as contextAPI from '../../api/context'
import { useContextStore } from '../../store/contextStore'
import type { CharacterResponse, CharacterListResponse, LocationResponse, LocationListResponse, ItemResponse, ItemListResponse, CommunityListResponse } from '../../types/api'

// Mock des modules
vi.mock('../../api/context')
vi.mock('../../store/contextStore')
vi.mock('./ContextSuggestionsPanel', () => ({
  ContextSuggestionsPanel: () => null,
}))

const mockUseContextStore = vi.mocked(useContextStore)

describe('ContextSelector', () => {
  const mockToggleCharacter = vi.fn()
  const mockToggleLocation = vi.fn()
  const mockToggleItem = vi.fn()
  const mockToggleSpecies = vi.fn()
  const mockToggleCommunity = vi.fn()
  const mockClearSelections = vi.fn()
  const mockSetElementLists = vi.fn()
  const mockGetElementMode = vi.fn(() => null)
  const mockSetElementMode = vi.fn()
  const mockSetSuggestions = vi.fn()
  const mockRefreshSuggestionsForTrigger = vi.fn()
  const mockIsElementSelected = vi.fn(() => false)

  const mockSelections = {
    characters_full: [],
    characters_excerpt: [],
    locations_full: [],
    locations_excerpt: [],
    items_full: [],
    items_excerpt: [],
    species_full: [],
    species_excerpt: [],
    communities_full: [],
    communities_excerpt: [],
    dialogues_examples: [],
  }

  const mockCharacter: CharacterResponse = {
    name: 'Test Character',
    data: { Résumé: 'Un héros du récit.', description: 'A test character' },
  }

  const mockLocation: LocationResponse = {
    name: 'Test Location',
    data: { description: 'A test location' },
  }

  const mockItem: ItemResponse = {
    name: 'Test Item',
    data: { description: 'A test item' },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    
    mockUseContextStore.mockReturnValue({
      selections: mockSelections,
      toggleCharacter: mockToggleCharacter,
      toggleLocation: mockToggleLocation,
      toggleItem: mockToggleItem,
      toggleSpecies: mockToggleSpecies,
      toggleCommunity: mockToggleCommunity,
      clearSelections: mockClearSelections,
      setElementLists: mockSetElementLists,
      getElementMode: mockGetElementMode,
      setElementMode: mockSetElementMode,
      setSuggestions: mockSetSuggestions,
      refreshSuggestionsForTrigger: mockRefreshSuggestionsForTrigger,
      isElementSelected: mockIsElementSelected,
      suggestions: [],
      gddDataRevision: 0,
    } as ReturnType<typeof useContextStore>)

    // Mock des appels API par défaut (page, page_size, total_pages pour pagination)
    vi.mocked(contextAPI.listCharacters).mockResolvedValue({
      characters: [mockCharacter],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    vi.mocked(contextAPI.listLocations).mockResolvedValue({
      locations: [mockLocation],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    vi.mocked(contextAPI.listItems).mockResolvedValue({
      items: [mockItem],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    vi.mocked(contextAPI.listSpecies).mockResolvedValue({
      species: [],
      total: 0,
    })
    vi.mocked(contextAPI.listCommunities).mockResolvedValue({
      communities: [],
      total: 0,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    vi.mocked(contextAPI.listNarrativeContexts).mockResolvedValue({
      items: [],
      total: 0,
    })
  })

  // --- Tests d'intégration Story 3.3 : suggestions automatiques ---

  it('coche un personnage → appelle refreshSuggestionsForTrigger (character)', async () => {
    const user = userEvent.setup()

    render(<ContextSelector />)
    await waitFor(() => expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument())

    const checkbox = screen.getByRole('checkbox')
    await user.click(checkbox)
    await waitFor(() =>
      expect(mockRefreshSuggestionsForTrigger).toHaveBeenCalledWith('character', 'Test Character', 'salutation')
    )
  })

  it('coche un personnage → le store rafraîchit les suggestions (mock délègue à setSuggestions)', async () => {
    const user = userEvent.setup()
    mockRefreshSuggestionsForTrigger.mockImplementationOnce(() => {
      mockSetSuggestions([{ type: 'location', name: 'Nef Centrale' }])
    })

    render(<ContextSelector />)
    await waitFor(() => expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument())

    const checkbox = screen.getByRole('checkbox')
    await user.click(checkbox)
    await waitFor(() =>
      expect(mockSetSuggestions).toHaveBeenCalledWith([
        { type: 'location', name: 'Nef Centrale' },
      ])
    )
  })

  it('désélectionner un personnage vide les suggestions', async () => {
    const user = userEvent.setup()
    // La sélection initiale contient déjà le personnage
    mockUseContextStore.mockReturnValue({
      selections: { ...mockSelections, characters_full: ['Test Character'] },
      toggleCharacter: mockToggleCharacter,
      toggleLocation: mockToggleLocation,
      toggleItem: mockToggleItem,
      toggleSpecies: mockToggleSpecies,
      toggleCommunity: mockToggleCommunity,
      clearSelections: mockClearSelections,
      setElementLists: mockSetElementLists,
      getElementMode: mockGetElementMode,
      setElementMode: mockSetElementMode,
      setSuggestions: mockSetSuggestions,
      isElementSelected: vi.fn((type) => type === 'characters'),
      suggestions: [],
      gddDataRevision: 0,
    } as ReturnType<typeof useContextStore>)

    render(<ContextSelector />)
    await waitFor(() => expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument())

    const checkbox = screen.getByRole('checkbox')
    await user.click(checkbox)
    await waitFor(() => expect(mockSetSuggestions).toHaveBeenCalledWith([]))
  })

  it('affiche les onglets Contexte GDD : Personnages, Lieux (contexte), Objets, Espèces, Communautés', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      expect(screen.getByText(/personnages/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^lieux$/i })).toBeInTheDocument()
      expect(screen.getByText(/objets/i)).toBeInTheDocument()
      expect(screen.getByText(/espèces/i)).toBeInTheDocument()
      expect(screen.getByText(/communautés/i)).toBeInTheDocument()
    })
  })

  it('affiche les 5 onglets GDD sur une ligne sans menu overflow ▾', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^personnages$/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^lieux$/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^objets$/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^espèces$/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^communautés$/i })).toBeInTheDocument()
    })

    expect(screen.queryByTestId('btn-overflow-tabs')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /règles de sélection/i })).toHaveLength(1)
  })

  it('expose la densité balanced ou tight sur la barre d’onglets', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      const tabBar = document.querySelector('[data-context-gdd-tab-density]')
      expect(tabBar).toBeInTheDocument()
      expect(['balanced', 'tight']).toContain(tabBar?.getAttribute('data-context-gdd-tab-density'))
    })
  })

  it('tronque les libellés d’onglets (ellipsis + title tooltip) pour éviter le chevauchement en panneau étroit', async () => {
    render(
      <div style={{ width: 280 }}>
        <ContextSelector />
      </div>,
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^personnages$/i })).toBeInTheDocument()
    })

    const personnages = screen.getByRole('button', { name: /^personnages$/i })
    const communautes = screen.getByRole('button', { name: /^communautés$/i })

    expect(personnages.style.flex).toBe('0 1 auto')
    expect(personnages.style.minWidth).toMatch(/^0(px)?$/)
    expect(personnages).toHaveAttribute('title', 'Personnages')
    expect(communautes).toHaveAttribute('title', 'Communautés')

    const label = personnages.querySelector('[data-testid="context-gdd-tab-label"]')
    expect(label).toBeTruthy()
    expect((label as HTMLElement).style.textOverflow).toBe('ellipsis')
    expect((label as HTMLElement).style.overflow).toBe('hidden')
  })

  it('charge les données au montage (première page paginée)', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      expect(contextAPI.listCharacters).toHaveBeenCalledWith({ page: 1, page_size: 50 })
      expect(contextAPI.listLocations).toHaveBeenCalledWith({ page: 1, page_size: 50 })
      expect(contextAPI.listItems).toHaveBeenCalledWith({ page: 1, page_size: 50 })
      expect(contextAPI.listSpecies).toHaveBeenCalled()
      expect(contextAPI.listCommunities).toHaveBeenCalledWith({ page: 1, page_size: 50 })
    })
  })

  it('affiche le champ de recherche', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      // 1c : le libellé de saisie est « Chercher une fiche… » ; le champ reste
      // identifié par son aria-label, stable quelle que soit la formulation.
      expect(screen.getByLabelText(/rechercher dans le gdd/i)).toBeInTheDocument()
    })
  })

  it('place la recherche au-dessus des onglets et trouve un lieu depuis Personnages', async () => {
    const user = userEvent.setup()
    render(<ContextSelector />)

    await waitFor(() => {
      expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument()
    })

    const search = screen.getByLabelText(/rechercher dans le gdd/i)
    const personnagesTab = screen.getByRole('button', { name: /^personnages$/i })
    expect(search.compareDocumentPosition(personnagesTab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.type(search, 'Test Location')

    await waitFor(() => {
      expect(screen.getByText('Test Location')).toBeInTheDocument()
      expect(screen.getByText('Lieu')).toBeInTheDocument()
    })
  })

  it('priorise l’onglet actif dans les résultats inter-onglets', async () => {
    const user = userEvent.setup()
    vi.mocked(contextAPI.listCharacters).mockResolvedValue({
      characters: [{ name: 'Alpha Place', data: {} }],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })
    vi.mocked(contextAPI.listLocations).mockResolvedValue({
      locations: [{ name: 'Alpha Spot', data: {} }],
      total: 1,
      page: 1,
      page_size: 50,
      total_pages: 1,
    })

    render(<ContextSelector />)
    await waitFor(() => expect(screen.getByText('Alpha Place')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /^lieux$/i }))
    await waitFor(() => expect(screen.getByText('Alpha Spot')).toBeInTheDocument())

    await user.type(screen.getByLabelText(/rechercher dans le gdd/i), 'Alpha')

    await waitFor(() => {
      const badges = screen.getAllByText(/^(Lieu|Personnage)$/)
      expect(badges[0]).toHaveTextContent('Lieu')
    })
  })

  describe('recherche inter-onglets', () => {
    const listedNames = () =>
      within(screen.getByTestId('context-list-scroll'))
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label'))

    beforeEach(() => {
      vi.mocked(contextAPI.listCharacters).mockResolvedValue({
        characters: [{ name: 'Alpha Place', data: {} }],
        total: 1,
        page: 1,
        page_size: 50,
        total_pages: 1,
      })
      vi.mocked(contextAPI.listLocations).mockResolvedValue({
        locations: [{ name: 'Alpha Spot', data: {} }],
        total: 1,
        page: 1,
        page_size: 50,
        total_pages: 1,
      })
    })

    async function searchAlpha(user: ReturnType<typeof userEvent.setup>) {
      await waitFor(() => expect(screen.getByText('Alpha Place')).toBeInTheDocument())
      await user.type(screen.getByLabelText(/rechercher dans le gdd/i), 'Alpha')
      await waitFor(() =>
        expect(listedNames()).toEqual(['Sélectionner Alpha Place', 'Sélectionner Alpha Spot'])
      )
    }

    it('cocher une fiche d’un autre type ne change pas l’ordre de la liste', async () => {
      const user = userEvent.setup()
      render(<ContextSelector />)
      await searchAlpha(user)

      await user.click(screen.getByRole('checkbox', { name: 'Sélectionner Alpha Spot' }))

      expect(mockToggleLocation).toHaveBeenCalledWith('Alpha Spot')
      expect(listedNames()).toEqual(['Sélectionner Alpha Place', 'Sélectionner Alpha Spot'])
    })

    it('cliquer la rangée d’un autre type ouvre le détail sans changer l’ordre', async () => {
      const user = userEvent.setup()
      const onItemSelected = vi.fn()
      const spot = { name: 'Alpha Spot', data: {} }
      vi.mocked(contextAPI.getLocation).mockResolvedValue(spot)
      render(<ContextSelector onItemSelected={onItemSelected} />)
      await searchAlpha(user)

      await user.click(screen.getByText(/Spot/))

      await waitFor(() => expect(onItemSelected).toHaveBeenCalledWith(spot, 'lieux'))
      expect(listedNames()).toEqual(['Sélectionner Alpha Place', 'Sélectionner Alpha Spot'])
    })
  })

  describe('recherche dans tout le catalogue', () => {
    const firstPage = {
      characters: [{ name: 'Ureste', data: {} }],
      total: 2,
      page: 1,
      page_size: 50,
      total_pages: 2,
    }

    it('trouve une fiche hors de la page 1 alors qu’une autre correspond déjà', async () => {
      const user = userEvent.setup()
      let resolveCatalog: (value: typeof firstPage) => void = () => {}
      vi.mocked(contextAPI.listCharacters).mockImplementation((params) =>
        params
          ? Promise.resolve(firstPage)
          : new Promise((resolve) => {
              resolveCatalog = resolve
            })
      )

      render(<ContextSelector />)
      await waitFor(() => expect(screen.getByText('Ureste')).toBeInTheDocument())

      await user.type(screen.getByLabelText(/rechercher dans le gdd/i), 'Ures')

      await waitFor(() => expect(contextAPI.listCharacters).toHaveBeenLastCalledWith())
      expect(screen.getByRole('checkbox', { name: 'Sélectionner Ureste' })).toBeInTheDocument()

      await act(async () => {
        resolveCatalog({
          ...firstPage,
          characters: [
            { name: 'Ureste', data: {} },
            { name: 'Uresaïr', data: {} },
          ],
        })
      })

      expect(await screen.findByRole('checkbox', { name: 'Sélectionner Uresaïr' })).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Sélectionner Ureste' })).toBeInTheDocument()
    })

    it('ne relance pas le chargement en boucle si le catalogue complet échoue', async () => {
      const user = userEvent.setup()
      vi.mocked(contextAPI.listCharacters).mockImplementation((params) =>
        params ? Promise.resolve(firstPage) : Promise.reject(new Error('panne'))
      )

      render(<ContextSelector />)
      await waitFor(() => expect(screen.getByText('Ureste')).toBeInTheDocument())

      await user.type(screen.getByLabelText(/rechercher dans le gdd/i), 'Zzz')

      expect(await screen.findByText(/aucun résultat/i)).toBeInTheDocument()
      const wholeCatalogCalls = vi
        .mocked(contextAPI.listCharacters)
        .mock.calls.filter(([params]) => !params)
      expect(wholeCatalogCalls).toHaveLength(1)
    })
  })

  it('permet de changer d\'onglet', async () => {
    const user = userEvent.setup()
    render(<ContextSelector />)

    await waitFor(() => {
      expect(screen.getByText(/personnages/i)).toBeInTheDocument()
    })

    const locationsTab = screen.getByRole('button', { name: /^lieux$/i })
    await user.click(locationsTab)

    // L'onglet Lieux est sélectionné
    expect(locationsTab).toBeInTheDocument()
  })

  it('appelle onItemSelected quand un élément est cliqué', async () => {
    const user = userEvent.setup()
    const mockOnItemSelected = vi.fn()
    
    vi.mocked(contextAPI.getCharacter).mockResolvedValue(mockCharacter)

    render(<ContextSelector onItemSelected={mockOnItemSelected} />)

    await waitFor(() => {
      expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument()
    })

    const characterItem = within(screen.getByTestId('context-list-scroll')).getByText('Test Character')
    await user.click(characterItem)

    await waitFor(() => {
      expect(contextAPI.getCharacter).toHaveBeenCalledWith('Test Character')
      expect(mockOnItemSelected).toHaveBeenCalledWith(mockCharacter, 'personnages')
    })
  })

  it('appelle toggleCharacter quand on coche un personnage', async () => {
    const user = userEvent.setup()
    render(<ContextSelector />)

    await waitFor(() => {
      expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument()
    })

    const characterItem = within(screen.getByTestId('context-list-scroll')).getByText('Test Character').closest('div')
    if (characterItem) {
      const checkbox = characterItem.querySelector('input[type="checkbox"]')
      if (checkbox) {
        await user.click(checkbox)
        expect(mockToggleCharacter).toHaveBeenCalledWith('Test Character')
      }
    }
  })

  it('affiche un indicateur de chargement pendant le chargement initial', async () => {
    const resolvers: Array<(v: unknown) => void> = []
    const createDeferred = () =>
      new Promise<unknown>((resolve) => { resolvers.push(resolve) })
    vi.mocked(contextAPI.listCharacters).mockReturnValue(createDeferred() as Promise<CharacterListResponse>)
    vi.mocked(contextAPI.listLocations).mockReturnValue(createDeferred() as Promise<LocationListResponse>)
    vi.mocked(contextAPI.listItems).mockReturnValue(createDeferred() as Promise<ItemListResponse>)
    vi.mocked(contextAPI.listSpecies).mockResolvedValue({ species: [], total: 0 })
    vi.mocked(contextAPI.listCommunities).mockReturnValue(createDeferred() as Promise<CommunityListResponse>)

    render(<ContextSelector />)

    expect(screen.getByText(/chargement/i)).toBeInTheDocument()

    if (resolvers[0]) resolvers[0]({ characters: [], total: 0, total_pages: 1 } as CharacterListResponse)
    if (resolvers[1]) resolvers[1]({ locations: [], total: 0, total_pages: 1 } as LocationListResponse)
    if (resolvers[2]) resolvers[2]({ items: [], total: 0, total_pages: 1 } as ItemListResponse)
    if (resolvers[3]) resolvers[3]({ communities: [], total: 0, total_pages: 1 } as CommunityListResponse)
    await waitFor(() => {
      expect(screen.queryByText(/chargement/i)).not.toBeInTheDocument()
    })
  })

  it('affiche une erreur si le chargement échoue', async () => {
    const errorMessage = 'Erreur de chargement'
    vi.mocked(contextAPI.listCharacters).mockRejectedValue(new Error(errorMessage))

    render(<ContextSelector />)

    await waitFor(() => {
      expect(screen.getByText(errorMessage)).toBeInTheDocument()
    })
  })

  it('erreur de chargement : « Réessayer » relit le GDD (repli de l’ex-page Générer, 20.11 lot D)', async () => {
    const user = userEvent.setup()
    vi.mocked(contextAPI.listCharacters).mockRejectedValueOnce(new Error('Erreur de chargement'))
    render(<ContextSelector />)
    const retry = await screen.findByRole('button', { name: 'Réessayer' })
    const callsBefore = vi.mocked(contextAPI.listCharacters).mock.calls.length
    await user.click(retry)
    await waitFor(() => expect(vi.mocked(contextAPI.listCharacters).mock.calls.length).toBeGreaterThan(callsBefore))
    await waitFor(() => expect(screen.queryByText('Erreur de chargement')).not.toBeInTheDocument())
  })

  it('affiche le résumé des sélections', async () => {
    mockUseContextStore.mockReturnValue({
      selections: {
        characters_full: ['Test Character'],
        characters_excerpt: [],
        locations_full: ['Test Location'],
        locations_excerpt: [],
        items_full: [],
        items_excerpt: [],
        species_full: [],
        species_excerpt: [],
        communities_full: [],
        communities_excerpt: [],
        dialogues_examples: [],
      },
      toggleCharacter: mockToggleCharacter,
      toggleLocation: mockToggleLocation,
      toggleItem: mockToggleItem,
      toggleSpecies: mockToggleSpecies,
      toggleCommunity: mockToggleCommunity,
      clearSelections: mockClearSelections,
      setElementLists: mockSetElementLists,
      getElementMode: mockGetElementMode,
      setElementMode: mockSetElementMode,
      setSuggestions: mockSetSuggestions,
      refreshSuggestionsForTrigger: mockRefreshSuggestionsForTrigger,
      isElementSelected: mockIsElementSelected,
      suggestions: [],
      gddDataRevision: 0,
    } as ReturnType<typeof useContextStore>)

    render(<ContextSelector />)

    await waitFor(() => {
      // Le résumé doit afficher le personnage sélectionné
      expect(within(screen.getByTestId('context-list-scroll')).getByText(/test character/i)).toBeInTheDocument()
    })
  })

  it('handleRemoveEntity : clic sur X dans le résumé appelle toggleCharacter avec le bon nom', async () => {
    const user = userEvent.setup()
    mockUseContextStore.mockReturnValue({
      selections: {
        characters_full: ['Test Character'],
        characters_excerpt: [],
        locations_full: [],
        locations_excerpt: [],
        items_full: [],
        items_excerpt: [],
        species_full: [],
        species_excerpt: [],
        communities_full: [],
        communities_excerpt: [],
        dialogues_examples: [],
      },
      toggleCharacter: mockToggleCharacter,
      toggleLocation: mockToggleLocation,
      toggleItem: mockToggleItem,
      toggleSpecies: mockToggleSpecies,
      toggleCommunity: mockToggleCommunity,
      clearSelections: mockClearSelections,
      setElementLists: mockSetElementLists,
      getElementMode: mockGetElementMode,
      setElementMode: mockSetElementMode,
      setSuggestions: mockSetSuggestions,
      isElementSelected: mockIsElementSelected,
      suggestions: [],
      gddDataRevision: 0,
    } as ReturnType<typeof useContextStore>)

    render(<ContextSelector />)

    await user.click(await screen.findByTestId('context-tools-toggle'))
    await user.click(await screen.findByTestId('selected-context-summary-toggle'))
    await user.click(await screen.findByRole('button', { name: /retirer test character/i }))

    expect(mockToggleCharacter).toHaveBeenCalledWith('Test Character')
  })

  it('handleSelectionPanelModeChange : clic sur le badge mode appelle setElementMode avec le bon entityType', async () => {
    const user = userEvent.setup()
    mockUseContextStore.mockReturnValue({
      selections: {
        characters_full: ['Test Character'],
        characters_excerpt: [],
        locations_full: [],
        locations_excerpt: [],
        items_full: [],
        items_excerpt: [],
        species_full: [],
        species_excerpt: [],
        communities_full: [],
        communities_excerpt: [],
        dialogues_examples: [],
      },
      toggleCharacter: mockToggleCharacter,
      toggleLocation: mockToggleLocation,
      toggleItem: mockToggleItem,
      toggleSpecies: mockToggleSpecies,
      toggleCommunity: mockToggleCommunity,
      clearSelections: mockClearSelections,
      setElementLists: mockSetElementLists,
      getElementMode: mockGetElementMode,
      setElementMode: mockSetElementMode,
      setSuggestions: mockSetSuggestions,
      refreshSuggestionsForTrigger: mockRefreshSuggestionsForTrigger,
      isElementSelected: mockIsElementSelected,
      suggestions: [],
      gddDataRevision: 0,
    } as ReturnType<typeof useContextStore>)

    render(<ContextSelector />)

    await user.click(await screen.findByTestId('selected-context-summary-toggle'))
    await user.click(await screen.findByTestId('mode-toggle-characters-Test Character'))

    expect(mockSetElementMode).toHaveBeenCalledWith('characters', 'Test Character', 'excerpt')
  })

  it('affiche nom et aperçu (résumé) ; le badge de type est réservé à la recherche', async () => {
    render(<ContextSelector />)

    await waitFor(() => {
      expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument()
    })
    expect(screen.getByText(/Un héros du récit\./)).toBeInTheDocument()
    // Ecran 1c : la liste est deja filtree par onglet, le badge y serait redondant.
    // Son affichage en recherche est couvert par ContextList.test.tsx.
    expect(within(screen.getByTestId('context-list-scroll')).queryByText('Personnage')).toBeNull()
  })

  it('réinitialise la sélection quand on change d\'onglet', async () => {
    const user = userEvent.setup()
    const mockOnItemSelected = vi.fn()
    
    vi.mocked(contextAPI.getCharacter).mockResolvedValue(mockCharacter)

    render(<ContextSelector onItemSelected={mockOnItemSelected} />)

    await waitFor(() => {
      expect(within(screen.getByTestId('context-list-scroll')).getByText('Test Character')).toBeInTheDocument()
    })

    // Sélectionner un personnage
    const characterItem = within(screen.getByTestId('context-list-scroll')).getByText('Test Character')
    await user.click(characterItem)

    await waitFor(() => {
      expect(mockOnItemSelected).toHaveBeenCalledWith(mockCharacter, 'personnages')
    })

    // Changer d'onglet
    const locationsTab = screen.getByRole('button', { name: /^lieux$/i })
    await user.click(locationsTab)

    // La sélection devrait être réinitialisée
    await waitFor(() => {
      expect(mockOnItemSelected).toHaveBeenLastCalledWith(null, null)
    })
  })
})

