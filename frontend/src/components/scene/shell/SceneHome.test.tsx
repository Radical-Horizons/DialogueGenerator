/**
 * Accueil de `/scene` : liste, vide, invité, erreur (story 20.5, lot C) ; totaux, lignes
 * complètes, distribution et « REPRENDRE » (story 20.26, lot A) ; barre « Filtrer et trier »,
 * état vide et pied (lot B).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as collectionsAPI from '../../../api/collections'
import * as dialogueSearchAPI from '../../../api/dialogueSearch'
import { resetSceneHomeStore, useSceneHomeStore } from '../../../store/sceneHomeStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SCENE_RESUME_STORAGE_KEY, type SceneResume } from '../../../utils/sceneResume'
import { SCENE_HOME_EMPTY_TEXT, SCENE_HOME_READ_ONLY, SceneHome, type SceneHomeProps } from './SceneHome'
import { castInitials, sceneCast, sceneExcerptView } from './sceneHomeModel'
import { formatSceneModified } from './sceneRoute'

vi.mock('../../../api/collections', () => ({ listCollections: vi.fn() }))
vi.mock('../../../api/dialogueSearch', () => ({ searchUnityDialogues: vi.fn() }))

const scene = (filename: string, modified_time: string, title: string, reply_count: number): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time,
  title,
  reply_count,
})

const SCENES = [
  scene('plis.json', '2026-11-01T09:00:00', "Rencontre dans les plis d'ossements", 11),
  scene('forgeron.json', '2026-12-02T09:00:00', 'Rencontre avec le forgeron itinérant', 19),
  scene('korga.json', '2026-10-01T09:00:00', "Rencontre initiale avec Korga l'Effritée", 6),
  scene('voknir.json', '2026-09-01T09:00:00', "Voknir, l'atelier du cartographe", 48),
]

beforeEach(() => {
  resetSceneHomeStore()
  vi.mocked(collectionsAPI.listCollections).mockResolvedValue([])
  vi.mocked(dialogueSearchAPI.searchUnityDialogues).mockResolvedValue({
    query: '',
    elapsed_ms: 0,
    document_ids: [],
    total: 0,
  })
})

afterEach(() => {
  window.localStorage.clear()
  vi.clearAllMocks()
})

function renderHome(props: Partial<SceneHomeProps> = {}) {
  const onCreateScene = vi.fn()
  const onOpenScene = vi.fn()
  const onResumeScene = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <SceneHome
      scenes={SCENES}
      isLoading={false}
      loadError={false}
      onCreateScene={onCreateScene}
      creating={false}
      createError={null}
      onOpenScene={onOpenScene}
      onResumeScene={onResumeScene}
      {...props}
      />
    </QueryClientProvider>,
  )
  return { onCreateScene, onOpenScene, onResumeScene, ...utils }
}

describe('SceneHome', () => {
  it('titre « Scènes », compteur mono, une ligne par scène, la plus récente en haut', () => {
    const { onOpenScene } = renderHome()

    expect(screen.getByRole('heading', { name: 'Scènes' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('4 SCÈNES · 84 RÉPLIQUES')
    const rows = screen.getAllByTestId('scene-home-item')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('Rencontre avec le forgeron itinérant')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent(/19 RÉPLIQUES · MODIFIÉE /)

    fireEvent.click(rows[1])
    expect(onOpenScene).toHaveBeenCalledWith(SCENES[0])
  })

  it('un seul bouton plein « Nouvelle scène ALT+N », qui crée', () => {
    const { onCreateScene } = renderHome()
    const button = screen.getByRole('button', { name: /Nouvelle scène/ })
    expect(button).toHaveTextContent('Nouvelle scèneALT+N')
    fireEvent.click(button)
    expect(onCreateScene).toHaveBeenCalledTimes(1)
  })

  it('pendant la création, le bouton ne relance rien', () => {
    renderHome({ creating: true })
    expect(screen.getByRole('button', { name: /Nouvelle scène/ })).toBeDisabled()
  })

  it('vide : phrase du board 06 et bouton', () => {
    renderHome({ scenes: [] })
    expect(screen.getByRole('heading', { name: "Aucune scène pour l'instant." })).toBeInTheDocument()
    expect(screen.getByText(SCENE_HOME_EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nouvelle scène/ })).toBeInTheDocument()
  })

  it('invité : aucun bouton, la lecture seule est dite', () => {
    renderHome({ onCreateScene: undefined })
    expect(screen.queryByRole('button', { name: /Nouvelle scène/ })).toBeNull()
    expect(screen.getByText(SCENE_HOME_READ_ONLY)).toBeInTheDocument()
  })

  it('échec de création : message dans l’Accueil', () => {
    renderHome({ createError: 'Création impossible : réseau' })
    expect(screen.getByRole('alert')).toHaveTextContent('Création impossible : réseau')
  })
})

const FORGERON: UnityDialogueMetadata = {
  ...scene('forgeron.json', '2026-12-02T09:00:00', 'Rencontre avec le forgeron itinérant', 19),
  excerpt: "Ah. Une présence qui marche sur le monde sans y laisser d'empreinte.",
  pending_count: 2,
  open_slot_count: 1209,
  empty_choice_count: 12,
  cast: [
    { name: "Grish T'vok", role: 'npc' },
    { name: 'Uresaïr', role: 'pc' },
  ],
}

function storeResume(resume: Partial<SceneResume> = {}) {
  window.localStorage.setItem(
    SCENE_RESUME_STORAGE_KEY,
    JSON.stringify({
      sceneId: 'forgeron',
      view: 'jouer',
      at: new Date().toISOString(),
      position: 'réponse 01 · Réussite, suite à écrire',
      ...resume,
    }),
  )
}

describe('SceneHome — lignes complètes (20.26)', () => {
  it('totaux : scènes, répliques, suites à écrire (milliers groupés)', () => {
    renderHome({ scenes: [FORGERON, SCENES[0]] })
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('2 SCÈNES · 30 RÉPLIQUES · 1 209 SUITES À ÉCRIRE')
  })

  it('ligne : extrait entre « », comptes dans l’ordre, compte nul omis, distribution PNJ puis PJ', () => {
    renderHome({ scenes: [FORGERON, { ...SCENES[0], pending_count: 0, empty_choice_count: 0, open_slot_count: 3 }] })
    const [first, second] = screen.getAllByTestId('scene-home-item')

    const excerpt = within(first).getByTestId('scene-home-excerpt')
    expect(excerpt).toHaveAttribute('data-kind', 'speech')
    expect(excerpt).toHaveTextContent("« Ah. Une présence qui marche sur le monde sans y laisser d'empreinte. »")
    expect(within(first).getByTestId('scene-home-meta')).toHaveTextContent(
      /^19 RÉPLIQUES · 2 À VALIDER · 1 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE /,
    )
    const cast = within(first).getByRole('group', { name: 'Distribution' })
    expect(cast).toHaveTextContent("GTGrish T'vok PNJ")
    expect(cast).toHaveTextContent('UUresaïr PJ')

    expect(within(second).getByTestId('scene-home-meta')).toHaveTextContent(/^11 RÉPLIQUES · 3 SUITES À ÉCRIRE · MODIFIÉE /)
    expect(within(second).queryByTestId('scene-home-excerpt')).toBeNull()
  })

  it('didascalie d’ouverture : sans guillemets ; distribution sans fiche depuis les locuteurs', () => {
    renderHome({
      scenes: [
        {
          ...SCENES[3],
          excerpt: '*Voknir est agenouillé, presque immobile.* Entrez.',
          speakers: ['Uresaïr', "Voknir Esh'Maradel"],
        },
      ],
    })
    const excerpt = screen.getByTestId('scene-home-excerpt')
    expect(excerpt).toHaveAttribute('data-kind', 'narration')
    expect(excerpt).toHaveTextContent(/^Voknir est agenouillé, presque immobile\.$/)
    expect(screen.getByTestId('scene-home-cast')).toHaveTextContent("VEVoknir Esh'Maradel PNJUUresaïr PJ")
  })

  it('JSON illisible : ni extrait ni comptes, la ligne reste', () => {
    renderHome({ scenes: [{ ...scene('casse.json', '2026-12-01T09:00:00', 'Cassée', 0), reply_count: null }] })
    const row = screen.getByTestId('scene-home-item')
    expect(within(row).queryByTestId('scene-home-excerpt')).toBeNull()
    expect(within(row).getByTestId('scene-home-meta')).toHaveTextContent(/^MODIFIÉE /)
  })

  it('téléphone : distribution sous le texte, position de reprise sous « REPRENDRE »', () => {
    storeResume()
    renderHome({ scenes: [FORGERON], compact: true })
    expect(screen.getByTestId('scene-home-item')).toHaveStyle({ display: 'flex', flexDirection: 'column' })
    expect(screen.getByTestId('scene-home-resume')).toHaveStyle({ flexWrap: 'wrap' })
  })
})

describe('SceneHome — REPRENDRE (20.26)', () => {
  it('nomme la scène, sa position et l’heure ; le clic la reprend', () => {
    storeResume({ at: new Date(2026, 11, 11, 11, 24).toISOString() })
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    const line = screen.getByTestId('scene-home-resume')
    expect(line).toHaveTextContent('REPRENDRE')
    expect(line).toHaveTextContent('Rencontre avec le forgeron itinérant — réponse 01 · Réussite, suite à écrire')
    expect(line).toHaveTextContent(/LAISSÉE (À|LE \d\d\/\d\d(\/\d{4})? À) 11:24/)
    fireEvent.click(line)
    expect(onResumeScene).toHaveBeenCalledWith(expect.objectContaining({ sceneId: 'forgeron', view: 'jouer' }))
  })

  it('↵ hors champ et hors bouton reprend ; ↵ sur une ligne de scène ne reprend pas', () => {
    storeResume()
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).toHaveBeenCalledTimes(1)

    const row = screen.getByTestId('scene-home-item')
    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(onResumeScene).toHaveBeenCalledTimes(1)
  })

  it('scène absente de la liste : pas de « REPRENDRE », ↵ ne fait rien', () => {
    storeResume({ sceneId: 'supprimee' })
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    expect(screen.queryByTestId('scene-home-resume')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).not.toHaveBeenCalled()
  })

  it('invité : la reprise se lit, aucun bouton de création', () => {
    storeResume()
    renderHome({ scenes: [FORGERON], onCreateScene: undefined })
    expect(screen.getByTestId('scene-home-resume')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nouvelle scène/ })).toBeNull()
  })
})

describe('sceneHomeModel', () => {
  it.each([
    ["Korga l'Effritée", 'KE'],
    ["Grish T'vok", 'GT'],
    ["Zaehria Neth'Varu, La Gardienne Vertébrale", 'ZN'],
    ['Uresaïr', 'U'],
    ["L'Éthérée", 'É'],
  ])('initiales de %s → %s', (name, expected) => {
    expect(castInitials(name)).toBe(expected)
  })

  it('extrait coupé dans une didascalie : refermée', () => {
    expect(sceneExcerptView('*Il se grave la peau, un liquide…')).toEqual({
      kind: 'narration',
      text: 'Il se grave la peau, un liquide…',
    })
    expect(sceneExcerptView('Un * seul reste du texte')).toEqual({ kind: 'speech', text: 'Un * seul reste du texte' })
  })

  it('extrait : le premier passage seul, rien de ce qui suit une didascalie', () => {
    expect(sceneExcerptView('Ah. *Il sourit.* Entrez.')).toEqual({ kind: 'speech', text: 'Ah.' })
    expect(sceneExcerptView('*Il se lève.* Entrez. *Il sourit.*')).toEqual({ kind: 'narration', text: 'Il se lève.' })
  })

  it('extrait coupé dans une didascalie ouverte après la parole : pas de `*` entre « »', () => {
    expect(sceneExcerptView('Bonjour. *Il se grave…')).toEqual({ kind: 'speech', text: 'Bonjour.' })
    expect(sceneExcerptView('*Il entre.* Bonjour. *Il se grave…')).toEqual({ kind: 'narration', text: 'Il entre.' })
  })

  it('distribution : un même personnage une seule fois, rôle PJ gardé', () => {
    const fromSheet = sceneCast({
      ...SCENES[0],
      cast: [
        { name: "Grish T'vok", role: 'npc' },
        { name: 'Grish T’vok', role: 'npc' },
        { name: 'Uresaïr', role: 'npc' },
        { name: 'Uresaïr', role: 'pc' },
      ],
    })
    expect(fromSheet.map((m) => [m.name, m.role])).toEqual([
      ["Grish T'vok", 'npc'],
      ['Uresaïr', 'pc'],
    ])
    const fromSpeakers = sceneCast({ ...SCENES[0], speakers: ['Korga', 'korga ', 'Uresair', 'Uresaïr'] })
    expect(fromSpeakers.map((m) => [m.name, m.role])).toEqual([
      ['Korga', 'npc'],
      ['Uresair', 'pc'],
    ])
  })

  it('distribution : 2e PNJ en second, PJ à la fin', () => {
    const cast = sceneCast({
      ...SCENES[0],
      cast: [
        { name: 'Uresaïr', role: 'pc' },
        { name: 'A', role: 'npc' },
        { name: 'B', role: 'npc' },
      ],
    })
    expect(cast.map((m) => [m.name, m.npcIndex])).toEqual([
      ['A', 0],
      ['B', 1],
      ['Uresaïr', null],
    ])
  })
})

describe('formatSceneModified', () => {
  const now = new Date(2026, 11, 3, 15, 0)
  it.each([
    [new Date(2026, 11, 3, 11, 24), "MODIFIÉE AUJOURD'HUI · 11:24"],
    [new Date(2026, 11, 2, 23, 0), 'MODIFIÉE HIER'],
    [new Date(2026, 11, 1, 9, 0), 'MODIFIÉE IL Y A 2 JOURS'],
    [new Date(2026, 3, 1, 9, 0), 'MODIFIÉE IL Y A 8 MOIS'],
    [new Date(2024, 0, 1, 9, 0), 'MODIFIÉE IL Y A 2 ANS'],
  ])('%s → %s', (date, expected) => {
    expect(formatSceneModified(date.toISOString(), now)).toBe(expected)
  })

  it('date illisible : rien', () => {
    expect(formatSceneModified('pas une date', now)).toBeNull()
  })
})

const ETHEREE: UnityDialogueMetadata = {
  ...scene('etheree.json', '2026-11-20T09:00:00', 'Le seuil', 4),
  cast: [
    { name: 'Uresaïr', role: 'npc' },
    { name: "L'Éthérée", role: 'pc' },
  ],
  pending_count: 1,
  open_slot_count: 2,
}

const LIST: UnityDialogueMetadata[] = [
  { ...SCENES[0], pending_count: 1, open_slot_count: 0, speakers: ['Zaehria'] },
  { ...SCENES[1], pending_count: 0, open_slot_count: 3, speakers: ['Grish', 'Uresaïr'] },
  { ...SCENES[2], speakers: ['Korga'], search_text: 'la voute cache un vide' },
  ETHEREE,
]

function lastShown(onShownChange: ReturnType<typeof vi.fn>): unknown {
  return onShownChange.mock.calls.at(-1)?.[0]
}

function rowTitles(): string[] {
  return screen
    .queryAllByTestId('scene-home-item')
    .map((row) => row.querySelector('span > span')?.textContent ?? '')
}

describe('SceneHome — barre « Filtrer et trier » (20.26 lot B)', () => {
  it('barre complète, puces comptées sur toute la liste, pied « TOUTES LES SCÈNES AFFICHÉES »', () => {
    const onShownChange = vi.fn()
    renderHome({ scenes: LIST, onShownChange })
    const bar = screen.getByRole('group', { name: 'Filtrer et trier' })
    expect(within(bar).getByPlaceholderText('Titre, personnage, réplique…')).toBeInTheDocument()
    expect(within(bar).getByTestId('scene-home-collection-skin')).toHaveTextContent('Collectiontoutes')
    expect(within(bar).getByTestId('scene-home-character-skin')).toHaveTextContent('Personnagetous')
    expect(within(bar).getByText('ÉTAT')).toBeInTheDocument()
    expect(within(bar).getByTestId('scene-home-chip-pending')).toHaveTextContent('À VALIDER2')
    expect(within(bar).getByRole('button', { name: 'À VALIDER, 2 scènes' })).toBeInTheDocument()
    expect(within(bar).getByTestId('scene-home-chip-pending')).toHaveAttribute('aria-pressed', 'false')
    expect(within(bar).getByTestId('scene-home-chip-open-slots')).toHaveTextContent('SUITES À ÉCRIRE2')
    expect(within(bar).getByTestId('scene-home-sort-skin')).toHaveTextContent("Trirécentes d'abord")
    expect(within(bar).getByRole('button', { name: /^Plus/ })).toHaveAttribute('aria-expanded', 'false')
    expect(lastShown(onShownChange)).toBe('TOUTES LES SCÈNES AFFICHÉES')
  })

  it('recherche « eth » : accents et casse ignorés, la distribution trouve L’Éthérée ; totaux inchangés', async () => {
    const onShownChange = vi.fn()
    renderHome({ scenes: LIST, onShownChange })
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'eth' } })
    expect(rowTitles()).toEqual(['Le seuil'])
    // Pied : le compte ne descend qu'une fois la recherche serveur rendue.
    expect(lastShown(onShownChange)).toBe('TOUTES LES SCÈNES AFFICHÉES')
    await waitFor(() => expect(lastShown(onShownChange)).toBe('1 SUR 4 AFFICHÉES'), { timeout: 2000 })
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('4 SCÈNES · 40 RÉPLIQUES · 5 SUITES À ÉCRIRE')
  })

  it('recherche : extrait, locuteurs et `search_text` sont lus', () => {
    renderHome({ scenes: [...LIST.slice(0, 3), { ...ETHEREE, excerpt: 'Une poussière dorée.' }] })
    const search = screen.getByTestId('scene-home-search')
    fireEvent.change(search, { target: { value: 'ZAEHRIA' } })
    expect(rowTitles()).toEqual(["Rencontre dans les plis d'ossements"])
    fireEvent.change(search, { target: { value: 'voûte' } })
    expect(rowTitles()).toEqual(["Rencontre initiale avec Korga l'Effritée"])
    fireEvent.change(search, { target: { value: 'poussiere' } })
    expect(rowTitles()).toEqual(['Le seuil'])
  })

  it('réplique lointaine : trouvée par la recherche plein texte après l’anti-rebond', async () => {
    vi.mocked(dialogueSearchAPI.searchUnityDialogues).mockResolvedValue({
      query: 'enclume',
      elapsed_ms: 1,
      document_ids: ['plis'],
      total: 1,
    })
    const onShownChange = vi.fn()
    renderHome({ scenes: LIST, onShownChange })
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'enclume' } })
    // En attente du serveur : ni « Aucune scène ne correspond. » ni « 0 SUR 4 ».
    expect(screen.getByTestId('scene-home-searching')).toHaveTextContent('Recherche…')
    expect(screen.queryByTestId('scene-home-no-match')).toBeNull()
    expect(onShownChange).not.toHaveBeenCalledWith('0 SUR 4 AFFICHÉES')
    await waitFor(() => expect(rowTitles()).toEqual(["Rencontre dans les plis d'ossements"]), { timeout: 2000 })
    expect(screen.queryByTestId('scene-home-searching')).toBeNull()
    expect(lastShown(onShownChange)).toBe('1 SUR 4 AFFICHÉES')
    expect(onShownChange).not.toHaveBeenCalledWith('0 SUR 4 AFFICHÉES')
    expect(dialogueSearchAPI.searchUnityDialogues).toHaveBeenCalledWith('enclume')
  })

  it('ids du serveur pour une requête précédente : écartés dès la frappe suivante', async () => {
    vi.mocked(dialogueSearchAPI.searchUnityDialogues).mockImplementation(async (query) => ({
      query,
      elapsed_ms: 1,
      document_ids: query === 'enclume' ? ['plis'] : [],
      total: query === 'enclume' ? 1 : 0,
    }))
    renderHome({ scenes: LIST })
    const search = screen.getByTestId('scene-home-search')
    fireEvent.change(search, { target: { value: 'enclume' } })
    await waitFor(() => expect(rowTitles()).toEqual(["Rencontre dans les plis d'ossements"]), { timeout: 2000 })
    fireEvent.change(search, { target: { value: 'korga' } })
    expect(rowTitles()).toEqual(["Rencontre initiale avec Korga l'Effritée"])
  })

  it('recherche plein texte en échec : filtre local seul', async () => {
    vi.mocked(dialogueSearchAPI.searchUnityDialogues).mockRejectedValue(new Error('503'))
    renderHome({ scenes: LIST })
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'korga' } })
    await waitFor(() => expect(dialogueSearchAPI.searchUnityDialogues).toHaveBeenCalled(), { timeout: 2000 })
    expect(rowTitles()).toEqual(["Rencontre initiale avec Korga l'Effritée"])
  })

  it('aucun résultat : texte du board ; « Retirer les filtres » remet recherche et filtres à zéro, pas le tri', async () => {
    const onShownChange = vi.fn()
    renderHome({ scenes: LIST, onShownChange })
    act(() => useSceneHomeStore.getState().setSort('name-asc'))
    fireEvent.click(screen.getByTestId('scene-home-chip-pending'))
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'introuvable' } })

    const empty = await screen.findByTestId('scene-home-no-match', {}, { timeout: 2000 })
    expect(empty).toHaveTextContent('Aucune scène ne correspond.')
    expect(empty).toHaveTextContent(
      "Les scènes qui répondent à la recherche et aux filtres s'affichent ici. Retirer un filtre, ou créer une nouvelle scène.",
    )
    expect(lastShown(onShownChange)).toBe('0 SUR 4 AFFICHÉES')

    fireEvent.click(screen.getByRole('button', { name: 'Retirer les filtres' }))
    expect(screen.getByTestId('scene-home-search')).toHaveValue('')
    expect(screen.getByTestId('scene-home-chip-pending')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(4)
    expect(useSceneHomeStore.getState().sort).toBe('name-asc')
    expect(lastShown(onShownChange)).toBe('TOUTES LES SCÈNES AFFICHÉES')
  })

  it('puces cumulées : À VALIDER + SUITES À ÉCRIRE = les scènes qui ont les deux', () => {
    renderHome({ scenes: LIST })
    fireEvent.click(screen.getByTestId('scene-home-chip-pending'))
    expect(rowTitles()).toEqual(['Le seuil', "Rencontre dans les plis d'ossements"])
    fireEvent.click(screen.getByTestId('scene-home-chip-open-slots'))
    expect(screen.getByTestId('scene-home-chip-open-slots')).toHaveAttribute('aria-pressed', 'true')
    expect(rowTitles()).toEqual(['Le seuil'])
    // Les comptes portent toujours sur toute la liste.
    expect(screen.getByTestId('scene-home-chip-pending')).toHaveTextContent('À VALIDER2')
  })

  it('personnage : distribution et locuteurs réunis, un seul « Uresaïr »', () => {
    renderHome({ scenes: LIST })
    const select = screen.getByRole('combobox', { name: 'Personnage' })
    const options = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options).toEqual(['tous', 'Grish', 'Korga', "L'Éthérée", 'Uresaïr', 'Zaehria'])
    fireEvent.change(select, { target: { value: 'uresair' } })
    expect(rowTitles()).toEqual(['Rencontre avec le forgeron itinérant', 'Le seuil'])
    expect(screen.getByTestId('scene-home-character-skin')).toHaveTextContent('PersonnageUresaïr')
  })

  it('collection : ne garde que ses scènes ; sans collection, le menu le dit', async () => {
    vi.mocked(collectionsAPI.listCollections).mockResolvedValue([
      {
        id: 'c1',
        name: 'Acte I',
        description: null,
        icon: null,
        owner_id: 'u',
        created_at: '',
        updated_at: '',
        dialogue_ids: ['Korga', 'etheree.json'],
      },
    ])
    renderHome({ scenes: LIST })
    const select = screen.getByRole('combobox', { name: 'Collection' })
    await within(select).findByRole('option', { name: 'Acte I' })
    fireEvent.change(select, { target: { value: 'c1' } })
    expect(rowTitles()).toEqual(['Le seuil', "Rencontre initiale avec Korga l'Effritée"])
    expect(screen.getByTestId('scene-home-collection-skin')).toHaveTextContent('CollectionActe I')
  })

  it('aucune collection : option « aucune collection » inactive', async () => {
    renderHome({ scenes: LIST })
    const option = await screen.findByRole('option', { name: 'aucune collection' })
    expect(option).toBeDisabled()
  })

  it('collection active supprimée ailleurs : filtre levé', async () => {
    useSceneHomeStore.getState().setFilters({ collectionId: 'disparue' })
    renderHome({ scenes: LIST })
    await waitFor(() => expect(useSceneHomeStore.getState().filters.collectionId).toBeNull())
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(4)
  })

  it('listage des collections en échec : « toutes » seul, filtre levé', async () => {
    vi.mocked(collectionsAPI.listCollections).mockRejectedValue(new Error('500'))
    useSceneHomeStore.getState().setFilters({ collectionId: 'c1' })
    renderHome({ scenes: LIST })
    await waitFor(() => expect(useSceneHomeStore.getState().filters.collectionId).toBeNull())
    const select = screen.getByRole('combobox', { name: 'Collection' })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['toutes'])
  })

  it('tri : titre A → Z, gardé sur ce poste sous la clé de l’Accueil', () => {
    renderHome({ scenes: LIST })
    fireEvent.change(screen.getByRole('combobox', { name: 'Tri' }), { target: { value: 'name-asc' } })
    expect(rowTitles()).toEqual([
      'Le seuil',
      'Rencontre avec le forgeron itinérant',
      "Rencontre dans les plis d'ossements",
      "Rencontre initiale avec Korga l'Effritée",
    ])
    expect(window.localStorage.getItem('dialogueGenerator.sceneHomeSort')).toBe('name-asc')
    expect(window.localStorage.getItem('dialogueGenerator.dialogueListSort')).toBeNull()
  })

  it('« plus longues » : les répliques que montre la ligne (`reply_count`)', () => {
    renderHome({ scenes: LIST })
    fireEvent.change(screen.getByRole('combobox', { name: 'Tri' }), { target: { value: 'size-desc' } })
    expect(rowTitles()).toEqual([
      'Rencontre avec le forgeron itinérant',
      "Rencontre dans les plis d'ossements",
      "Rencontre initiale avec Korga l'Effritée",
      'Le seuil',
    ])
  })

  it('recherche, filtres et tri survivent au démontage (aller-retour dans une scène)', () => {
    const first = renderHome({ scenes: LIST })
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'rencontre' } })
    fireEvent.click(screen.getByTestId('scene-home-chip-open-slots'))
    fireEvent.change(screen.getByRole('combobox', { name: 'Tri' }), { target: { value: 'date-asc' } })
    first.unmount()

    renderHome({ scenes: LIST })
    expect(screen.getByTestId('scene-home-search')).toHaveValue('rencontre')
    expect(screen.getByTestId('scene-home-chip-open-slots')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('scene-home-sort-skin')).toHaveTextContent("anciennes d'abord")
    expect(rowTitles()).toEqual(['Rencontre avec le forgeron itinérant'])
  })

  it('↵ dans le champ de recherche ne déclenche pas « REPRENDRE »', () => {
    storeResume()
    const { onResumeScene } = renderHome({ scenes: [FORGERON, ...LIST.slice(0, 1)] })
    const search = screen.getByTestId('scene-home-search')
    act(() => search.focus())
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onResumeScene).not.toHaveBeenCalled()
  })

  it('démontage : le pied est retiré', () => {
    const onShownChange = vi.fn()
    const { unmount } = renderHome({ scenes: LIST, onShownChange })
    unmount()
    expect(lastShown(onShownChange)).toBeNull()
  })

  it('Accueil vide (aucune scène) : ni barre ni pied', () => {
    const onShownChange = vi.fn()
    renderHome({ scenes: [], onShownChange })
    expect(screen.queryByRole('group', { name: 'Filtrer et trier' })).toBeNull()
    expect(lastShown(onShownChange)).toBeNull()
  })
})
