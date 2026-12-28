/**
 * Fiche de scène en tête du graphe (story 20.4 lot A).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../testFixtures/AppProviders'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { SceneSheetBar } from './SceneSheetBar'
import { useGraphStore } from '../../store/graphStore'
import { useAuthStore } from '../../store/authStore'
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { useAppearanceStore } from '../../store/appearanceStore'
import { DEFAULT_APPEARANCE } from '../../utils/appearance'
import { defaultPlaceTint } from '../../utils/sceneAmbiance'
import { useGddImageStore } from '../../store/gddImageStore'
import { mockViewportWidth } from '../../test/mockViewportWidth'
import { apiRefusal } from '../../testFixtures/apiErrors'

const gddImageApi = vi.hoisted(() => ({
  getGddImageIndex: vi.fn(),
  getGddImageBlob: vi.fn(),
  uploadGddImage: vi.fn(),
  deleteGddImage: vi.fn(),
}))

vi.mock('../../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/gddImages')>()),
  ...gddImageApi,
}))

vi.mock('../../api/authorProfiles', () => ({
  listAuthorProfilesApi: vi.fn().mockResolvedValue([]),
  listPrebuiltAuthorProfilesApi: vi.fn().mockResolvedValue([]),
}))


function node(id: string, speaker: string) {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, speaker, line: '*Il salue Uresaïr.*', choices: [] },
  }
}

function expand() {
  fireEvent.click(screen.getByRole('button', { name: /déplier la fiche/ }))
}

function setAmbiance(ambiance: 'pleine' | 'reduite' | 'aucune') {
  useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance }, systemDark: true })
}

beforeEach(() => {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
  // Les cas d'avant la story 20.20 décrivent le board `Main`, qui est l'Ambiance Aucune.
  setAmbiance('aucune')
  useGraphStore.getState().resetGraph()
  // Catalogue déjà chargé à la révision GDD courante : aucun appel réseau.
  useSceneCatalogStore.setState({
    characters: [
      { name: "Grish T'vok", data: { notion_page_id: 'page-grish' } },
      { name: 'Korga', data: { notion_page_id: 'page-korga' } },
      { name: "L'Éthérée", data: {} },
    ],
    places: [{ name: 'La Forge', data: { notion_page_id: 'page-forge' } }],
    loadedRevision: useGddRevisionStore.getState().revision,
  })
  const nodes = [node('START', "Grish T'vok"), node('b', "Grish T'vok"), node('c', 'Grish T’vok')]
  useGraphStore.setState({
    documentId: 'forgeron',
    document: {
      schemaVersion: '1.2.0',
      title: 'Rencontre avec le forgeron',
      nodes: nodes.map(({ data }) => data),
    },
    nodes,
  })
})

describe('SceneSheetBar', () => {
  it('repliée en bandeau, déduite sans rien écrire', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const summary = screen.getByTestId('scene-sheet-summary')
    // Board `Main` : titre serif de 30 px sur sa ligne, avec états et dépliage.
    expect(screen.getByRole('heading', { level: 1, name: 'Rencontre avec le forgeron' })).toHaveStyle({ fontSize: '30px' })
    // Story 20.10 : la distribution en puces (initiales, nom, rôle), plus de « face à ».
    const chips = within(summary).getAllByTestId('scene-sheet-chip')
    expect(chips.map((chip) => chip.textContent)).toEqual(["GTGrish T'vokPNJ", 'URUresaïrPJ'])
    expect(summary).toHaveTextContent('lieu à préciser')
    expect(summary).toHaveTextContent('sans brief')
    expect(screen.getByText('Déduite — vérifier')).toBeInTheDocument()

    expand()

    expect(useGraphStore.getState().scene).toBeNull()
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
  })

  it('téléphone (board `Mobile`) : repliée, un seul bouton de 44 px qui dit la distribution, le lieu et ce qui attend', () => {
    const viewport = mockViewportWidth(375)
    try {
      render(<SceneSheetBar />, { wrapper: AppProviders })
      const sheet = screen.getByTestId('scene-sheet')
      const band = within(sheet).getByRole('button')
      expect(band).toHaveStyle({ height: '44px', width: '100%' })
      expect(band).toHaveAttribute('aria-expanded', 'false')
      // Le titre est dans l'en-tête de la scène ; la graphie à vérifier passe avant « fiche de scène ».
      expect(within(sheet).queryByRole('heading')).toBeNull()
      expect(band).toHaveTextContent("GTURGrish T'vok · Uresaïr · lieu à préciser1 à vérifier ▾")

      fireEvent.click(band)
      expect(within(sheet).getByRole('button', { name: /replier la fiche/ })).toHaveStyle({ minHeight: '44px' })
      expect(within(sheet).getByRole('button', { name: /fiche de scène ▾/ })).toHaveStyle({ minHeight: '44px' })
      fireEvent.click(within(sheet).getByRole('button', { name: /replier la fiche/ }))
      expect(within(sheet).getByRole('button')).toHaveTextContent('1 à vérifier ▾')

      act(() => viewport.setWidth(820))
      expect(within(sheet).getByRole('heading', { level: 1 })).toHaveTextContent('Rencontre avec le forgeron')
    } finally {
      viewport.restore()
    }
  })

  it('téléphone : fiche déduite puis enregistrée, « fiche de scène ▾ » revient', () => {
    const viewport = mockViewportWidth(375)
    try {
      useGraphStore.setState({ nodes: [node('START', "Grish T'vok")] })
      render(<SceneSheetBar />, { wrapper: AppProviders })
      expect(screen.getByRole('button')).toHaveTextContent('déduite, à vérifier ▾')
      act(() => useGraphStore.getState().updateScene((sheet) => ({ ...sheet, brief: 'Une fissure.' })))
      expect(screen.getByRole('button')).toHaveTextContent('fiche de scène ▾')
    } finally {
      viewport.restore()
    }
  })

  it('ligne repliée : puces du board, rond sur la couleur du locuteur du Script, PJ sur fond relevé (20.10)', () => {
    useGraphStore.setState({
      scene: {
        npcs: [
          { name: "Grish T'vok", entryId: null },
          { name: 'Korga', entryId: null },
        ],
        pc: { name: 'Uresaïr', entryId: null },
        place: { name: 'La Forge', entryId: null },
        brief: 'Deux mains pour une fissure.',
        linkedEntries: [],
        tones: [],
        authorProfileId: null,
      } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const summary = screen.getByTestId('scene-sheet-summary')
    const distribution = within(summary).getByRole('group', { name: 'Distribution' })
    const chips = within(distribution).getAllByTestId('scene-sheet-chip')
    expect(chips.map((chip) => chip.textContent)).toEqual(["GTGrish T'vokPNJ", 'KOKorgaPNJ', 'URUresaïrPJ'])
    const dot = (chip: HTMLElement) => chip.firstElementChild as HTMLElement
    expect(dot(chips[0]).style.background).toBe('var(--dg-speaker-first)')
    expect(dot(chips[1]).style.background).toBe('var(--dg-speaker-second)')
    expect(dot(chips[2]).style.background).toBe('var(--dg-surface-node-header)')
    expect(chips[0]).toHaveStyle({ height: '26px', borderRadius: '99px' })
    expect(dot(chips[0])).toHaveStyle({ width: '18px' })
    // Lieu et brief suivent les puces (board `Main` : ni point ni nom de teinte en Aucune).
    expect(summary.textContent).toMatch(/UresaïrPJLIEULa ForgeBRIEFDeux mains pour une fissure\.$/)
    expect(screen.queryByTestId('scene-sheet-place-dot')).toBeNull()
    expect(screen.getByTestId('scene-sheet').style.background).toBe('var(--dg-surface-base)')
  })

  it('ligne repliée, trois PNJ : le troisième sur fond relevé, noms tronqués sans perdre rond ni rôle', () => {
    useGraphStore.setState({
      scene: {
        npcs: [
          { name: "Grish T'vok", entryId: null },
          { name: 'Korga', entryId: null },
          { name: 'Valkazer le Très Long Nom de la Forge', entryId: null },
        ],
        pc: { name: 'Uresaïr', entryId: null },
        place: null,
        brief: '',
        linkedEntries: [],
      } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const summary = screen.getByTestId('scene-sheet-summary')
    const distribution = within(summary).getByRole('group', { name: 'Distribution' })
    expect(distribution).toHaveStyle({ overflow: 'hidden' })
    expect(distribution.style.minWidth).toMatch(/^0(px)?$/)
    const chips = within(distribution).getAllByTestId('scene-sheet-chip')
    expect(chips).toHaveLength(4)
    const third = chips[2]
    const dot = third.firstElementChild as HTMLElement
    expect(dot.style.background).toBe('var(--dg-surface-node-header)')
    expect(dot.style.color).toBe('var(--dg-text-body)')
    const name = within(third).getByText('Valkazer le Très Long Nom de la Forge')
    expect(name).toHaveStyle({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
    expect(within(third).getByText('PNJ')).toHaveStyle({ flex: '0 0 auto' })
  })

  it('ligne repliée, distribution vide : « PNJ à préciser » et « PJ à préciser »', () => {
    useGraphStore.setState({
      scene: { npcs: [], pc: null, place: null, brief: '', linkedEntries: [] } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    const summary = screen.getByTestId('scene-sheet-summary')
    expect(within(summary).queryAllByTestId('scene-sheet-chip')).toHaveLength(0)
    expect(within(summary).getByRole('group', { name: 'Distribution' })).toHaveTextContent(
      'PNJ à préciserPJ à préciser',
    )
  })

  it('Ambiance Pleine (story 20.20) : puces de 30 px aux initiales de 28 px, lieu teinté, lavis du bandeau', () => {
    setAmbiance('pleine')
    useGraphStore.setState({
      scene: {
        npcs: [{ name: "Grish T'vok", entryId: null }],
        pc: { name: 'Uresaïr', entryId: null },
        place: { name: 'Caravane-atelier', entryId: null, tint: 'braise' },
        brief: 'Deux mains pour une fissure.',
        linkedEntries: [],
      } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const chips = screen.getAllByTestId('scene-sheet-chip')
    expect(chips[0]).toHaveStyle({ height: '30px' })
    const initials = chips[0].firstElementChild as HTMLElement
    expect(initials).toHaveStyle({ width: '28px', height: '28px' })
    expect(initials.style.color).toBe('var(--dg-speaker-on)')
    const place = screen.getByTestId('scene-sheet-place-chip')
    expect(place).toHaveTextContent('LIEUCaravane-atelierBRAISE')
    expect(screen.getByTestId('scene-sheet-place-dot').style.background).toBe('var(--dg-ambiance-braise-accent)')
    const section = screen.getByTestId('scene-sheet')
    expect(section.style.background).toContain('linear-gradient(90deg')
    expect(section.style.background).toContain('var(--dg-ambiance-braise-wash)')
    // Aucun texte teinté : titre, noms et brief gardent leurs couleurs.
    expect(screen.getByRole('heading', { level: 1 }).style.color).toBe('var(--dg-text-strong)')
  })

  it('Ambiance Réduite (lot A) : comme Pleine ; teinte tirée du nom du lieu sans choix', () => {
    setAmbiance('reduite')
    useGraphStore.setState({
      scene: { npcs: [], pc: null, place: { name: 'La Forge', entryId: null }, brief: '', linkedEntries: [] } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    const tint = defaultPlaceTint('La Forge')!
    expect(screen.getByTestId('scene-sheet-place-chip')).toHaveAttribute('data-tint', tint)
    expect(screen.getByTestId('scene-sheet').style.background).toContain(`var(--dg-ambiance-${tint}-wash)`)
  })

  it('R22-A3 : sans lieu, ni lavis ; puce LIEU à point pointillé, « à préciser » ; Aucune : « lieu à préciser »', () => {
    setAmbiance('pleine')
    useGraphStore.setState({
      scene: { npcs: [], pc: null, place: null, brief: '', linkedEntries: [] } as never,
    })
    const view = render(<SceneSheetBar />, { wrapper: AppProviders })
    const chip = screen.getByTestId('scene-sheet-place-chip')
    expect(chip).toHaveTextContent(/^LIEUà préciser$/)
    expect(chip).not.toHaveAttribute('data-tint')
    const dot = screen.getByTestId('scene-sheet-place-dot')
    expect(dot.style.border).toBe('1px dashed var(--dg-ambiance-dashed)')
    expect(dot.style.background).toBe('transparent')
    expect(screen.getByTestId('scene-sheet').style.background).toBe('var(--dg-surface-base)')
    view.unmount()

    setAmbiance('aucune')
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expect(screen.queryByTestId('scene-sheet-place-chip')).toBeNull()
    expect(screen.getByTestId('scene-sheet-summary')).toHaveTextContent('lieu à préciser')
  })

  it('lavis posé : libellés et texte estompé passent en text.secondary ; sans lavis, inchangés', () => {
    setAmbiance('pleine')
    useGraphStore.setState({
      scene: {
        npcs: [],
        pc: null,
        place: { name: 'La Forge', entryId: null, tint: 'ocre' },
        brief: '',
        linkedEntries: [],
      } as never,
    })
    const view = render(<SceneSheetBar />, { wrapper: AppProviders })
    const section = screen.getByTestId('scene-sheet')
    expect(section.style.getPropertyValue('--dg-text-label')).toBe('var(--dg-text-secondary)')
    expect(section.style.getPropertyValue('--dg-text-muted')).toBe('var(--dg-text-secondary)')
    view.unmount()

    setAmbiance('aucune')
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expect(screen.getByTestId('scene-sheet').style.getPropertyValue('--dg-text-label')).toBe('')
  })

  it('nouvelle scène repliée : « Nouvelle scène · chaque champ s’écrit sur place » sur la ligne du titre', () => {
    useGraphStore.setState({
      nodes: [],
      scene: { npcs: [], pc: null, place: null, brief: '', linkedEntries: [] } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expect(screen.getByText('Nouvelle scène · chaque champ s’écrit sur place')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /replier la fiche/ }))
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Nouvelle scène · chaque champ s’écrit sur place')).toBeInTheDocument()
  })

  it('R22-A6 : huit teintes sous le lieu ; un clic écrit `place.tint`, garde le lieu, marque à enregistrer', () => {
    setAmbiance('pleine')
    useGraphStore.setState({
      scene: {
        npcs: [],
        pc: null,
        place: { name: 'La Forge', entryId: 'page-forge' },
        brief: '',
        linkedEntries: [],
      } as never,
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    const group = screen.getByRole('radiogroup', { name: 'Teinte' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Braise',
      'Cuivre',
      'Ocre',
      'Mousse',
      'Ardoise',
      'Violet',
      'Prune',
      'Cendre',
    ])
    const fallback = defaultPlaceTint('La Forge')!
    expect(group.querySelector(`[data-tint="${fallback}"]`)).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('scene-sheet-tint-state')).toHaveTextContent('TIRÉE DU NOM DU LIEU')

    const pick = fallback === 'ardoise' ? 'Mousse' : 'Ardoise'
    fireEvent.click(within(group).getByRole('radio', { name: pick }))

    const state = useGraphStore.getState()
    expect(state.scene?.place).toEqual({ name: 'La Forge', entryId: 'page-forge', tint: pick.toLowerCase() })
    expect(state.sceneDirty).toBe(true)
    expect(within(group).getByRole('radio', { name: pick })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('scene-sheet-tint-state')).toHaveTextContent(pick.toUpperCase())

    // La teinte suit le lieu pendant la frappe ; lieu effacé, elle part avec.
    fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value: 'La Forge basse' } })
    expect(useGraphStore.getState().scene?.place).toMatchObject({ name: 'La Forge basse', tint: pick.toLowerCase() })
    // Un autre lieu perd la teinte choisie : même lieu, même teinte (R22-A1).
    fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value: 'Sous un pont' } })
    expect(useGraphStore.getState().scene?.place).toEqual({ name: 'Sous un pont', entryId: null })
    fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value: '' } })
    expect(useGraphStore.getState().scene?.place).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Teinte' })).toBeNull()
  })

  it('R22-A6 : ni teintes en lecture seule ni en Ambiance Aucune', () => {
    useGraphStore.setState({
      scene: { npcs: [], pc: null, place: { name: 'La Forge', entryId: null }, brief: '', linkedEntries: [] } as never,
    })
    const view = render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    expect(screen.queryByRole('radiogroup', { name: 'Teinte' })).toBeNull()
    view.unmount()

    setAmbiance('pleine')
    useGraphStore.setState({ canEditDocument: false })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    expect(screen.queryByRole('radiogroup', { name: 'Teinte' })).toBeNull()
  })

  it('absente sans dialogue ouvert', () => {
    useGraphStore.setState({ documentId: null })

    render(<SceneSheetBar />, { wrapper: AppProviders })

    expect(screen.queryByTestId('scene-sheet')).not.toBeInTheDocument()
  })

  it('le brief, le lieu et le PJ s’écrivent sur place et marquent le dialogue à enregistrer', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    fireEvent.change(screen.getByRole('textbox', { name: 'Brief de la scène' }), {
      target: { value: 'Il propose de réparer.' },
    })
    fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value: 'Sous un pont' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'PJ' }), {
      target: { value: 'Vethraak' },
    })

    const state = useGraphStore.getState()
    expect(state.scene).toMatchObject({
      brief: 'Il propose de réparer.',
      place: { name: 'Sous un pont', entryId: null },
      pc: { name: 'Vethraak' },
    })
    expect(state.sceneDirty).toBe(true)
    expect(state.hasUnsavedChanges).toBe(true)
  })

  it('PJ parmi les seuls jouables ; L’Éthérée n’est pas proposée comme PNJ', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    const options = within(screen.getByRole('combobox', { name: 'PJ' })).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'à préciser',
      'Uresaïr',
      "L'Éthérée",
      'Vethraak',
      'Eonundé Alinen-Egan',
    ])

    fireEvent.click(screen.getByRole('button', { name: '+ Personnage' }))
    fireEvent.focus(screen.getByTestId('scene-sheet-add-character'))
    const suggestions = within(screen.getByRole('listbox'))
    expect(suggestions.getByRole('option', { name: 'Korga' })).toBeInTheDocument()
    expect(suggestions.queryByRole('option', { name: "L'Éthérée" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Korga' }))

    expect(useGraphStore.getState().scene?.npcs).toContainEqual({
      name: 'Korga',
      entryId: 'page-korga',
    })
  })

  it('propose la graphie et ne réécrit qu’au clic', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    const speakers = () => useGraphStore.getState().nodes.map((n) => n.data.speaker)
    expect(speakers()).toContain('Grish T’vok')

    fireEvent.click(screen.getByRole('button', { name: "Écrire « Grish T'vok »" }))

    expect(speakers()).toEqual(["Grish T'vok", "Grish T'vok", "Grish T'vok"])
  })

  it('« Attribuer à » réécrit les répliques sans locuteur', () => {
    useGraphStore.setState((state) => ({ nodes: [...state.nodes, node('vide', '')] }))
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    fireEvent.click(screen.getByRole('button', { name: "Attribuer à Grish T'vok" }))

    expect(useGraphStore.getState().nodes.find((n) => n.id === 'vide')?.data.speaker).toBe(
      "Grish T'vok",
    )
  })

  it('retirer un PNJ le sort de la fiche', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    fireEvent.click(screen.getByRole('button', { name: "Retirer le PNJ Grish T'vok" }))

    expect(useGraphStore.getState().scene?.npcs).toEqual([])
    expect(useGraphStore.getState().sceneDirty).toBe(true)
  })

  it('un lieu du GDD tapé autrement prend son nom ; une espace laisse écrire plus long', () => {
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    const type = (value: string) =>
      fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value } })

    type('la forge')
    expect(useGraphStore.getState().scene?.place).toEqual({
      name: 'La Forge',
      entryId: 'page-forge',
    })

    type('la forge ')
    expect(useGraphStore.getState().scene?.place?.name).toBe('la forge ')
    type('La Forge du nord')
    expect(useGraphStore.getState().scene?.place).toEqual({
      name: 'La Forge du nord',
      entryId: null,
    })
  })

  it('une fiche liée se retire', () => {
    useGraphStore.getState().updateScene((sheet) => ({
      ...sheet,
      linkedEntries: [{ category: 'chapters', name: 'Le seuil', entryId: null }],
    }))
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer la fiche Le seuil' }))
    expect(useGraphStore.getState().scene?.linkedEntries).toEqual([])
    expect(screen.getByText(/Pour en ajouter une : @ dans le brief, ou le tiroir Contexte/)).toBeInTheDocument()
  })

  it('invité : la distribution se lit ; ni fiche à déplier, ni menu, ni catalogue demandé', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    const { load } = useSceneCatalogStore.getState()
    const loadCatalog = vi.fn()
    useSceneCatalogStore.setState({ load: loadCatalog })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    useSceneCatalogStore.setState({ load })
    const sheet = screen.getByTestId('scene-sheet')
    expect(sheet).toHaveTextContent("Grish T'vok")
    expect(within(sheet).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByText('Lecture seule')).toBeNull()
    expect(loadCatalog).not.toHaveBeenCalled()
  })

  it('lecture seule : sans droit d’écriture', () => {
    useGraphStore.setState({ canEditDocument: false })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Brief de la scène' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Brief de la scène' })).toHaveTextContent('Aucun brief.')
    expect(screen.queryByRole('combobox', { name: 'Profil d’auteur' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'tension' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter un ton' })).not.toBeInTheDocument()
    expect(screen.getByTestId('scene-sheet-place')).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'PJ' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '+ Personnage' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Écrire «/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Pour en ajouter une/)).not.toBeInTheDocument()
  })
})

describe('SceneSheetBar — images des fiches (story 20.20 lot B)', () => {
  const GRISH = '1c36e4d21b4580f28124e9ddf8d9359e'
  const URESAIR = '2c36e4d21b4580f28124e9ddf8d9359e'

  beforeEach(() => {
    useGddImageStore.getState().reset()
    gddImageApi.getGddImageIndex.mockReset().mockResolvedValue({ [GRISH]: { version: 'v1', source: 'notion' } })
    gddImageApi.getGddImageBlob.mockReset().mockResolvedValue(new Blob(['webp']))
    gddImageApi.uploadGddImage.mockReset().mockResolvedValue({ entry_id: URESAIR, version: 'v9', source: 'manual' })
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${Math.random()}`)
    useGraphStore.setState({
      scene: {
        npcs: [{ name: "Grish T'vok", entryId: GRISH }],
        pc: { name: 'Uresaïr', entryId: URESAIR },
        place: { name: 'Caravane-atelier', entryId: null, tint: 'braise' },
        brief: '',
        linkedEntries: [],
      } as never,
    })
  })

  it('Pleine : portrait de 28 px dans la puce du PNJ illustré, filigrane en haut du bandeau, avant les commandes du titre', async () => {
    setAmbiance('pleine')
    // Commandes de la ligne de titre larges de 230 px : le filigrane finit 20 px avant elles
    // (posées sur l'image, elles passaient sous 4,5:1).
    const rect = HTMLElement.prototype.getBoundingClientRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'scene-sheet-title-controls') return { width: 230 } as DOMRect
      return rect.call(this)
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })

    const portrait = await screen.findByTestId('scene-sheet-portrait')
    expect(portrait).toHaveStyle({ width: '28px', height: '28px', objectFit: 'cover' })
    expect(within(screen.getAllByTestId('scene-sheet-chip')[0]).getByTestId('scene-sheet-portrait')).toBe(portrait)
    // Le PJ, sans image, garde ses initiales.
    expect(within(screen.getAllByTestId('scene-sheet-chip')[1]).queryByTestId('scene-sheet-portrait')).toBeNull()
    const filigrane = await screen.findByTestId('scene-sheet-filigrane')
    expect(filigrane).toHaveAttribute('alt', '')
    expect(filigrane).toHaveStyle({ position: 'absolute', right: '290px', top: '0px', width: '184px', height: '72px' })
    // Posé au milieu du bandeau, il se fond à gauche, à droite et en bas : aucun bord net.
    const mask = filigrane.style.maskImage || filigrane.style.webkitMaskImage
    expect(mask).toMatch(/to right, transparent.*transparent 97%\), linear-gradient\(to bottom.*transparent 97%\)/)
    spy.mockRestore()
    expect(gddImageApi.getGddImageIndex).toHaveBeenCalledTimes(1)
    expect(gddImageApi.getGddImageBlob).toHaveBeenCalledWith(GRISH, 'portrait', 'v1')
    // La puce et le filigrane partagent la même image : une seule lecture.
    expect(gddImageApi.getGddImageBlob).toHaveBeenCalledTimes(1)
  })

  it.each(['reduite', 'aucune'] as const)('%s : ni portrait, ni filigrane, ni requête', (level) => {
    setAmbiance(level)
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expect(screen.queryByTestId('scene-sheet-portrait')).toBeNull()
    expect(screen.queryByTestId('scene-sheet-filigrane')).toBeNull()
    expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
    expect(gddImageApi.getGddImageBlob).not.toHaveBeenCalled()
  })

  it('« Image… » dépose le fichier choisi pour la fiche et dit « IMAGE ENREGISTRÉE »', async () => {
    setAmbiance('pleine')
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    expect(screen.getByRole('button', { name: "Image de Grish T'vok…" })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Image de Uresaïr…' })).toBeInTheDocument()
    // Le lieu n'a pas de fiche : pas de bouton.
    expect(screen.queryByRole('button', { name: 'Image de Caravane-atelier…' })).toBeNull()

    const file = new File(['png'], 'uresair.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Fichier image de Uresaïr'), { target: { files: [file] } })
    expect(await screen.findByText('IMAGE ENREGISTRÉE')).toBeInTheDocument()
    expect(gddImageApi.uploadGddImage).toHaveBeenCalledWith(URESAIR, file, 'uresair.png')
  })

  it('refus du serveur : son message, rien d’enregistré', async () => {
    setAmbiance('pleine')
    gddImageApi.uploadGddImage.mockRejectedValue(apiRefusal('Image illisible.'))
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()

    fireEvent.change(screen.getByLabelText('Fichier image de Uresaïr'), {
      target: { files: [new File(['x'], 'x.png', { type: 'image/png' })] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('Image illisible.')
    expect(screen.queryByText('IMAGE ENREGISTRÉE')).toBeNull()
  })

  it.each(['reduite', 'aucune'] as const)(
    '%s : « Image… » reste à l’écrivain ; le dépôt est enregistré sans aucune lecture d’image',
    async (level) => {
      setAmbiance(level)
      render(<SceneSheetBar />, { wrapper: AppProviders })
      expand()

      fireEvent.change(screen.getByLabelText("Fichier image de Grish T'vok"), {
        target: { files: [new File(['png'], 'grish.png', { type: 'image/png' })] },
      })
      expect(await screen.findByText('IMAGE ENREGISTRÉE')).toBeInTheDocument()
      expect(gddImageApi.uploadGddImage).toHaveBeenCalledTimes(1)
      expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
      expect(gddImageApi.getGddImageBlob).not.toHaveBeenCalled()
      expect(screen.queryByTestId('scene-sheet-portrait')).toBeNull()
    },
  )

  it('lecteur : aucun « Image… »', () => {
    setAmbiance('pleine')
    useGraphStore.setState({ canEditDocument: false })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expand()
    expect(screen.queryByRole('button', { name: /^Image de / })).toBeNull()
  })

  it('lieu déduit par le serveur : « DÉDUIT » et distribution tirée du dialogue ; choisir un lieu efface les deux', () => {
    setAmbiance('reduite')
    useGraphStore.setState({
      scene: {
        npcs: [],
        pc: null,
        place: { name: 'La Forge', entryId: 'page-forge', inferred: true },
        brief: '',
        linkedEntries: [],
        castDeduced: true,
      },
    })
    render(<SceneSheetBar />, { wrapper: AppProviders })
    expect(screen.getByTestId('scene-sheet-place-chip')).toHaveTextContent('DÉDUIT')
    expect(screen.getAllByTestId('scene-sheet-chip')[0]).toHaveTextContent("Grish T'vok")
    expect(screen.getByText('Déduite — vérifier')).toBeInTheDocument()

    expand()
    fireEvent.change(screen.getByTestId('scene-sheet-place'), { target: { value: 'Sous un pont' } })
    const scene = useGraphStore.getState().scene
    expect(scene?.place).toEqual({ name: 'Sous un pont', entryId: null })
    expect(scene?.castDeduced).toBeUndefined()
    expect(scene?.npcs.map((npc) => npc.name)).toEqual(["Grish T'vok"])
    expect(screen.queryByTestId('scene-sheet-place-inferred')).toBeNull()
  })
})
