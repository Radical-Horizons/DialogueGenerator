/**
 * Accueil de `/scene` : liste, vide, invité, erreur (story 20.5, lot C) ; totaux, lignes
 * complètes, distribution et « REPRENDRE » (story 20.26, lot A) ; barre « Filtrer et trier »,
 * état vide et pied (lot B) ; sélection, gestes de lot, collections, menu d'une scène (lot C).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as collectionsAPI from '../../../api/collections'
import * as dialogueSearchAPI from '../../../api/dialogueSearch'
import * as dialoguesAPI from '../../../api/dialogues'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import * as batchValidationAPI from '../../../api/batchValidation'
import { resetSceneHomeStore, useSceneHomeStore } from '../../../store/sceneHomeStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SCENE_RESUME_STORAGE_KEY, type SceneResume } from '../../../utils/sceneResume'
import { SCENE_HOME_EMPTY_TEXT, SCENE_HOME_GUEST_EMPTY_TEXT } from './home/EmptySceneHome'
import { preloadHomeWindows } from './home/homeWindows'
import { SceneHome, type SceneHomeProps } from './SceneHome'
import { castInitials, sceneCast, sceneExcerptView } from './sceneHomeModel'
import { formatSceneModified } from '../../../utils/sceneRoute'
import { toastManager } from '../../../store/toastStore'
import { useGddImageStore } from '../../../store/gddImageStore'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import { redesignText } from '../../../theme/redesignTokens'
import { apiRefusal } from '../../../testFixtures/apiErrors'

const gddImageApi = vi.hoisted(() => ({
  getGddImageIndex: vi.fn(),
  getGddImageBlob: vi.fn(),
}))
vi.mock('../../../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/gddImages')>()),
  ...gddImageApi,
}))

vi.mock('../../../api/collections', () => ({
  listCollections: vi.fn(),
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  deleteCollection: vi.fn(),
  addDialoguesToCollection: vi.fn(),
}))
vi.mock('../../../api/dialogueSearch', () => ({ searchUnityDialogues: vi.fn() }))
vi.mock('../../../api/unityDialogues', () => ({ deleteUnityDialogue: vi.fn() }))
vi.mock('../../../api/batchValidation', () => ({
  BATCH_VALIDATE_JOB_MIN: 20,
  batchValidateSync: vi.fn(),
  startBatchValidateJob: vi.fn(),
  getBatchValidateJob: vi.fn(),
  cancelBatchValidateJob: vi.fn(),
}))
vi.mock('../../../api/dialogues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/dialogues')>()),
  validateDocumentSchema: vi.fn(),
  batchExportUnityDialogues: vi.fn(),
}))
vi.mock('../../../api/exports', () => ({
  getExportLogs: vi.fn().mockResolvedValue({ entries: [], total_count: 0, success_count: 0, failure_count: 0 }),
}))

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

beforeAll(preloadHomeWindows)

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
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <SceneHome
          scenes={SCENES}
          isLoading={false}
          loadFailure={null}
          onRetryLoad={vi.fn()}
          canWrite
          onCreateScene={onCreateScene}
          creating={false}
          createError={null}
          onOpenScene={onOpenScene}
          onResumeScene={onResumeScene}
          {...props}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { onCreateScene, onOpenScene, onResumeScene, ...utils }
}

/** Ce que l'enveloppe passe à un invité. */
const AS_GUEST = { canWrite: false, onCreateScene: undefined }

describe('SceneHome', () => {
  it('titre « Scènes », compteur mono, une ligne par scène, la plus récente en haut', () => {
    useSceneHomeStore.setState({ view: 'liste' })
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

  it("« OUVERTE AUX INVITÉS » se lit chez tout compte, pas chez l'invité", () => {
    useSceneHomeStore.setState({ view: 'liste' })
    const rights = { can_read: true, can_edit: true, is_owner: false }
    renderHome({
      scenes: [
        { ...SCENES[1], guest_visible: true, capabilities: { ...rights, can_delete: false } },
        { ...SCENES[0], guest_visible: true, capabilities: { ...rights, can_edit: false, can_delete: false } },
        { ...SCENES[2], guest_visible: false, capabilities: { ...rights, can_delete: true } },
      ],
    })

    const marks = screen
      .getAllByTestId('scene-home-row')
      .map((row) => /OUVERTE AUX INVITÉS/.test(row.textContent ?? ''))
    expect(marks).toEqual([true, false, false])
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

  it('invité sans scène ouverte : une phrase et « Connexion », rien à créer', () => {
    renderHome({ scenes: [], ...AS_GUEST })
    expect(screen.getByRole('heading', { name: "Aucune scène pour l'instant." })).toBeInTheDocument()
    expect(screen.getByText(SCENE_HOME_GUEST_EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Connexion' })).toHaveAttribute('href', '/login')
    expect(screen.queryByText(SCENE_HOME_EMPTY_TEXT)).toBeNull()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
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
  // Mise en page de la vue Liste (board `Bibliotheque`) ; la vue Couvertures a ses propres tests.
  beforeEach(() => {
    useSceneHomeStore.setState({ view: 'liste' })
  })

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

  it('Pleine (20.20 lot B) : chaque membre garde sa puce (nom, rôle, ordre) ; portrait à la place des initiales s’il y en a un', async () => {
    const GRISH = '1c36e4d21b4580f28124e9ddf8d9359e'
    const URESAIR = '2c36e4d21b4580f28124e9ddf8d9359e'
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' } })
    gddImageApi.getGddImageIndex.mockResolvedValue({
      [GRISH]: { version: 'v1', source: 'notion' },
      [URESAIR]: { version: 'v2', source: 'manual' },
    })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${Math.random()}`)
    try {
      renderHome({
        scenes: [
          {
            ...SCENES[1],
            cast: [
              { name: "Grish T'vok", role: 'npc', entry_id: GRISH },
              { name: 'Korga', role: 'npc', entry_id: null },
              { name: 'Uresaïr', role: 'pc', entry_id: URESAIR },
            ],
          },
        ],
      })
      const cast = screen.getByRole('group', { name: 'Distribution' })
      await waitFor(() => expect(within(cast).getAllByTestId('scene-home-cast-portrait')).toHaveLength(2))
      const [first, second] = within(cast).getAllByTestId('scene-home-cast-portrait')
      // Même taille que la pastille qu'il remplace : rien ne bouge à l'arrivée de l'index.
      expect(first).toHaveStyle({ width: '20px', height: '20px' })
      expect(first).toHaveAttribute('alt', '')
      expect(second).toHaveStyle({ width: '20px', height: '20px' })
      // Noms, rôles et ordre PNJ puis PJ intacts ; Korga, sans fiche, garde ses initiales.
      expect(cast).toHaveTextContent("Grish T'vok PNJKKorga PNJUresaïr PJ")
      expect(within(cast).getAllByTestId('scene-home-cast-portrait')[0].nextElementSibling).toHaveTextContent("Grish T'vok")
    } finally {
      createObjectURL.mockRestore()
      useGddImageStore.getState().reset()
      useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    }
  })

  it('Réduite (20.20 lot B) : aucune requête d’image, la distribution en initiales', () => {
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'reduite' } })
    try {
      renderHome({
        scenes: [{ ...SCENES[1], cast: [{ name: "Grish T'vok", role: 'npc', entry_id: '1c36e4d21b4580f28124e9ddf8d9359e' }] }],
      })
      expect(screen.getByRole('group', { name: 'Distribution' })).toHaveTextContent("GTGrish T'vok PNJ")
      expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
    } finally {
      useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    }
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
  // Ligne REPRENDRE de la vue Liste ; la carte de la vue Couvertures est testée plus bas.
  beforeEach(() => {
    useSceneHomeStore.setState({ view: 'liste' })
  })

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
    renderHome({ scenes: [FORGERON], ...AS_GUEST })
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
    // Fiche liée (20.20 lot B) : la première graphie qui en porte une.
    const linked = sceneCast({
      ...SCENES[0],
      cast: [
        { name: 'Korga', role: 'npc', entry_id: null },
        { name: 'korga', role: 'npc', entry_id: 'abc' },
      ],
    })
    expect(linked.map((m) => [m.name, m.entryId])).toEqual([['Korga', 'abc']])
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
    .map((row) => within(row).getByTestId('scene-home-title').textContent ?? '')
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
    expect(within(bar).getByTestId('scene-home-chip-pending')).toHaveTextContent('À VALIDER 2')
    expect(within(bar).getByRole('button', { name: 'À VALIDER, 2 scènes' })).toBeInTheDocument()
    expect(within(bar).getByTestId('scene-home-chip-pending')).toHaveAttribute('aria-pressed', 'false')
    expect(within(bar).getByTestId('scene-home-chip-open-slots')).toHaveTextContent('SUITES À ÉCRIRE 2')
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

  it('aucun résultat pour un invité : rien ne l’invite à créer une scène', async () => {
    renderHome({ scenes: LIST, ...AS_GUEST })
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'introuvable' } })

    const empty = await screen.findByTestId('scene-home-no-match', {}, { timeout: 2000 })
    expect(empty).toHaveTextContent("Les scènes qui répondent à la recherche et aux filtres s'affichent ici.")
    expect(empty).not.toHaveTextContent('nouvelle scène')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les filtres' }))
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(4)
  })

  it('puces cumulées : À VALIDER + SUITES À ÉCRIRE = les scènes qui ont les deux', () => {
    renderHome({ scenes: LIST })
    fireEvent.click(screen.getByTestId('scene-home-chip-pending'))
    expect(rowTitles()).toEqual(['Le seuil', "Rencontre dans les plis d'ossements"])
    fireEvent.click(screen.getByTestId('scene-home-chip-open-slots'))
    expect(screen.getByTestId('scene-home-chip-open-slots')).toHaveAttribute('aria-pressed', 'true')
    expect(rowTitles()).toEqual(['Le seuil'])
    // Les comptes portent toujours sur toute la liste.
    expect(screen.getByTestId('scene-home-chip-pending')).toHaveTextContent('À VALIDER 2')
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

const COLLECTION = {
  id: 'c1',
  name: 'Acte I',
  description: null,
  icon: null,
  owner_id: 'u',
  created_at: '',
  updated_at: '',
  dialogue_ids: ['korga'],
}

function checkRows(...titles: string[]) {
  for (const title of titles) fireEvent.click(screen.getByRole('checkbox', { name: `Sélectionner « ${title} »` }))
}

describe('SceneHome — fonctions de la liste (20.26 lot C)', () => {
  it('auteur : une case par ligne ; cocher fait paraître « n SÉLECTIONNÉES », « Désélectionner » la retire', () => {
    renderHome()
    expect(screen.getAllByTestId('scene-home-item-checkbox')).toHaveLength(4)
    expect(screen.queryByTestId('scene-home-selection')).toBeNull()

    checkRows('Rencontre avec le forgeron itinérant', "Rencontre initiale avec Korga l'Effritée")
    const bar = screen.getByRole('group', { name: 'Scènes sélectionnées' })
    expect(within(bar).getByTestId('scene-home-selection-count')).toHaveTextContent('2 SÉLECTIONNÉES')
    expect(
      screen.getByRole('checkbox', { name: 'Sélectionner « Rencontre avec le forgeron itinérant »' }),
    ).toBeChecked()

    fireEvent.click(within(bar).getByRole('button', { name: 'Désélectionner' }))
    expect(screen.queryByTestId('scene-home-selection')).toBeNull()
  })

  it('« Tout sélectionner » prend les scènes affichées, filtres compris ; re-clic : aucune', () => {
    renderHome()
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'rencontre' } })
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(3)
    checkRows('Rencontre avec le forgeron itinérant')
    fireEvent.click(screen.getByRole('button', { name: 'Tout sélectionner' }))
    expect(screen.getByTestId('scene-home-selection-count')).toHaveTextContent('3 SÉLECTIONNÉES')
    fireEvent.click(screen.getByRole('button', { name: 'Tout sélectionner' }))
    expect(screen.queryByTestId('scene-home-selection')).toBeNull()
  })

  it('une scène qui disparaît du listing quitte la sélection', () => {
    const { rerender } = renderHome()
    checkRows('Rencontre avec le forgeron itinérant', "Rencontre initiale avec Korga l'Effritée")
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    rerender(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <SceneHome
            scenes={SCENES.filter((s) => s.filename !== 'korga.json')}
            isLoading={false}
            loadFailure={null}
            onRetryLoad={vi.fn()}
            creating={false}
            createError={null}
            onOpenScene={vi.fn()}
            canWrite
          />
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('scene-home-selection-count')).toHaveTextContent('1 SÉLECTIONNÉE')
  })

  const validateFromMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Actions sur « Rencontre avec le forgeron itinérant »' }))
    fireEvent.click(screen.getByTestId('dialogue-list-context-validate-schema'))
  }

  it('« Vérifier l’export Unity » du menu d’une scène ouvre le verdict', async () => {
    vi.mocked(dialoguesAPI.validateDocumentSchema).mockResolvedValue({
      is_valid: false,
      errors: ['line manquant sur START'],
      error_count: 1,
    } as never)
    renderHome()
    validateFromMenu()
    await waitFor(() =>
      expect(screen.getByTestId('schema-validation-panel')).toHaveTextContent('line manquant sur START'),
    )
    expect(dialoguesAPI.validateDocumentSchema).toHaveBeenCalledExactlyOnceWith('forgeron')
  })

  it('liste illisible : cause dite, « Réessayer » la relance', () => {
    const onRetryLoad = vi.fn()
    renderHome({ scenes: null, loadFailure: "Les scènes n'ont pas pu être lues : serveur injoignable.", onRetryLoad })
    expect(screen.getByRole('alert')).toHaveTextContent("Les scènes n'ont pas pu être lues : serveur injoignable.")
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(onRetryLoad).toHaveBeenCalledOnce()
  })

  it('validation du schéma en échec : le panneau dit pourquoi', async () => {
    vi.mocked(dialoguesAPI.validateDocumentSchema).mockRejectedValue(apiRefusal('serveur muet'))
    renderHome()
    validateFromMenu()
    await waitFor(() => expect(screen.getByTestId('schema-validation-panel')).toHaveTextContent('serveur muet'))
  })

  it('export par lot : une scène en échec est nommée, et se réexporte seule', async () => {
    vi.mocked(dialoguesAPI.batchExportUnityDialogues).mockImplementation(async ({ document_ids: [id] }) =>
      (id === 'korga'
        ? { exported: [], failed: [{ id, errors: ["Une réponse n'a pas de texte."], structured_errors: [{ code: 'x', message: "Une réponse n'a pas de texte.", node_id: 'node-7' }] }] }
        : { exported: [`${id}.json`], failed: [] }) as never)
    const onOpenSceneAt = vi.fn()
    renderHome({ onOpenSceneAt })
    checkRows('Rencontre avec le forgeron itinérant', "Rencontre initiale avec Korga l'Effritée")
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    expect(await screen.findByTestId('batch-export-failure-item')).toHaveTextContent(
      "Une réponse n'a pas de texte.Rencontre initiale avec Korga l'Effritée",
    )
    fireEvent.click(screen.getByRole('button', { name: /^aller à « Rencontre initiale/ }))
    expect(onOpenSceneAt).toHaveBeenCalledWith('korga', 'node-7')
    fireEvent.click(screen.getByTestId('batch-export-retry-failures'))
    await waitFor(() => expect(dialoguesAPI.batchExportUnityDialogues).toHaveBeenCalledTimes(3))
    expect(vi.mocked(dialoguesAPI.batchExportUnityDialogues).mock.lastCall?.[0].document_ids).toEqual(['korga'])
    expect(await screen.findByTestId('batch-export-failure-item')).toBeInTheDocument()
  })

  it('« Arrêter l’export » : les scènes restantes ne partent pas', async () => {
    let finishFirst = () => {}
    vi.mocked(dialoguesAPI.batchExportUnityDialogues).mockReturnValue(
      new Promise((resolve) => (finishFirst = () => resolve({ exported: ['forgeron.json'], failed: [] } as never))),
    )
    renderHome()
    checkRows(
      'Rencontre avec le forgeron itinérant',
      "Rencontre initiale avec Korga l'Effritée",
      "Rencontre dans les plis d'ossements",
    )
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    expect(await screen.findByTestId('batch-export-progress')).toHaveTextContent('1/3')
    fireEvent.click(screen.getByRole('button', { name: "Arrêter l'export" }))
    await act(async () => finishFirst())
    expect(await screen.findByTestId('batch-export-summary')).toHaveTextContent('Export en lot annulé')
    expect(dialoguesAPI.batchExportUnityDialogues).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('batch-export-stop')).toBeNull()
  })

  it('invité : ni case, ni menu, ni export, ni filtre réservé aux comptes ; recherche et ouverture marchent', () => {
    const { onOpenScene } = renderHome(AS_GUEST)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('combobox', { name: 'Collection' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Exports|^Plus|À VALIDER|SUITES À ÉCRIRE/ })).toBeNull()
    fireEvent.contextMenu(screen.getAllByTestId('scene-home-item')[0]!)
    expect(screen.queryByRole('menu')).toBeNull()
    // Les collections sont fermées à l'invité : l'écran ne les demande pas.
    expect(collectionsAPI.listCollections).not.toHaveBeenCalled()
    fireEvent.change(screen.getByTestId('scene-home-search'), { target: { value: 'korga' } })
    fireEvent.click(screen.getByTestId('scene-home-item'))
    expect(onOpenScene).toHaveBeenCalledWith(SCENES[2])
  })

  it('« Nouvelle collection… » avec deux scènes cochées : créée avec elles', async () => {
    vi.mocked(collectionsAPI.createCollection).mockResolvedValue({ ...COLLECTION, id: 'c-new', name: 'Acte II' })
    vi.mocked(collectionsAPI.addDialoguesToCollection).mockResolvedValue(
      undefined as unknown as Awaited<ReturnType<typeof collectionsAPI.addDialoguesToCollection>>,
    )
    renderHome()
    checkRows('Rencontre avec le forgeron itinérant', "Rencontre initiale avec Korga l'Effritée")
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const create = await within(select).findByRole('option', { name: 'Nouvelle collection…' })
    fireEvent.change(select, { target: { value: (create as HTMLOptionElement).value } })
    const dialog = screen.getByRole('dialog', { name: 'Nouvelle collection' })
    expect(within(dialog).getByTestId('collection-form-name')).toHaveFocus()
    fireEvent.change(within(dialog).getByTestId('collection-form-name'), { target: { value: 'Acte II' } })
    fireEvent.click(within(dialog).getByTestId('collection-form-submit'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nouvelle collection' })).toBeNull())
    expect(collectionsAPI.createCollection).toHaveBeenCalledWith({ name: 'Acte II', description: null, icon: null })
    expect(collectionsAPI.addDialoguesToCollection).toHaveBeenCalledWith('c-new', ['forgeron', 'korga'])
    expect(useSceneHomeStore.getState().filters.collectionId).toBeNull()
  })

  it('création en échec : message dans le formulaire, rien de créé', async () => {
    vi.mocked(collectionsAPI.createCollection).mockRejectedValue(apiRefusal('Nom déjà pris'))
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const create = await within(select).findByRole('option', { name: 'Nouvelle collection…' })
    fireEvent.change(select, { target: { value: (create as HTMLOptionElement).value } })
    fireEvent.change(screen.getByTestId('collection-form-name'), { target: { value: 'X' } })
    fireEvent.click(screen.getByTestId('collection-form-submit'))
    expect(await screen.findByTestId('collection-form-error')).toHaveTextContent('Nom déjà pris')
    expect(collectionsAPI.addDialoguesToCollection).not.toHaveBeenCalled()
  })

  it('collection filtrée : « Modifier » et « Supprimer » ; supprimer lève le filtre', async () => {
    vi.mocked(collectionsAPI.listCollections).mockResolvedValue([COLLECTION])
    vi.mocked(collectionsAPI.deleteCollection).mockResolvedValue({ removed_dialogue_count: 1 } as Awaited<
      ReturnType<typeof collectionsAPI.deleteCollection>
    >)
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    await within(select).findByRole('option', { name: 'Acte I' })
    expect(within(select).queryByRole('option', { name: 'Supprimer « Acte I »…' })).toBeNull()
    fireEvent.change(select, { target: { value: 'c1' } })
    expect(within(select).getByRole('option', { name: 'Modifier « Acte I »…' })).toBeInTheDocument()
    const remove = within(select).getByRole('option', { name: 'Supprimer « Acte I »…' }) as HTMLOptionElement
    fireEvent.change(select, { target: { value: remove.value } })
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer la collection' })
    expect(within(confirm).getByTestId('confirm-dialog-cancel')).toHaveFocus()
    fireEvent.click(within(confirm).getByTestId('confirm-dialog-confirm'))
    await waitFor(() => expect(useSceneHomeStore.getState().filters.collectionId).toBeNull())
    expect(collectionsAPI.deleteCollection).toHaveBeenCalledWith('c1')
  })

  it('suppression de collection en échec : message, collection et filtre gardés', async () => {
    vi.mocked(collectionsAPI.listCollections).mockResolvedValue([COLLECTION])
    vi.mocked(collectionsAPI.deleteCollection).mockRejectedValue(apiRefusal('Refusé'))
    useSceneHomeStore.getState().setFilters({ collectionId: 'c1' })
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const remove = (await within(select).findByRole('option', { name: 'Supprimer « Acte I »…' })) as HTMLOptionElement
    fireEvent.change(select, { target: { value: remove.value } })
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'))
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer la collection' })
    expect(await within(confirm).findByTestId('collection-delete-error')).toHaveTextContent('Refusé')
    expect(useSceneHomeStore.getState().filters.collectionId).toBe('c1')
  })

  it('validation par lot, une scène fautive : « ouvrir » mène à la scène sur le nœud fautif', async () => {
    vi.mocked(batchValidationAPI.batchValidateSync).mockImplementation(async (ids) => ({
      items: ids.map((id) =>
        id === 'korga'
          ? {
              document_id: id,
              status: 'invalid' as const,
              issues: [{ type: 'x', message: 'Lien cassé', severity: 'error' as const, source: 'graph' as const, node_id: 'node-7' }],
              validated_at: '2026-12-11T10:00:00',
            }
          : { document_id: id, status: 'valid' as const, issues: [], validated_at: '2026-12-11T10:00:00' },
      ),
      cancelled: false,
      started_at: '',
      finished_at: '',
      valid_count: 0,
      invalid_count: 0,
      skipped_count: 0,
    }))
    const onOpenSceneAt = vi.fn()
    renderHome({ onOpenSceneAt })
    checkRows('Rencontre avec le forgeron itinérant', "Rencontre initiale avec Korga l'Effritée")
    fireEvent.click(screen.getByRole('button', { name: "Vérifier l'export Unity" }))
    const report = await screen.findByTestId('batch-validation-modal')
    fireEvent.click(await within(report).findByRole('button', { name: /Korga l'Effritée — à corriger/ }))
    expect(onOpenSceneAt).toHaveBeenCalledWith('korga', 'node-7')
  })

  it('menu d’une scène : « ⋯ » met le focus dans le menu ; supprimer recharge le listing', async () => {
    vi.mocked(unityDialoguesAPI.deleteUnityDialogue).mockResolvedValue(undefined as never)
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onScenesChanged = vi.fn().mockResolvedValue(undefined)
    const scenes = SCENES.map((s) => ({ ...s, capabilities: { can_read: true, can_edit: true, can_delete: true, is_owner: true } }))
    renderHome({ scenes, onScenesChanged })
    const more = screen.getByRole('button', { name: 'Actions sur « Rencontre avec le forgeron itinérant »' })
    fireEvent.click(more)
    const menu = screen.getByRole('menu', { name: 'Actions sur Rencontre avec le forgeron itinérant' })
    expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus()
    fireEvent.click(within(menu).getByTestId('dialogue-list-context-delete'))
    await waitFor(() => expect(onScenesChanged).toHaveBeenCalledTimes(1))
    expect(unityDialoguesAPI.deleteUnityDialogue).toHaveBeenCalledWith('forgeron.json')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    confirmSpy.mockRestore()
  })

  it('suppression refusée : toast, ligne gardée, listing non relu', async () => {
    vi.mocked(unityDialoguesAPI.deleteUnityDialogue).mockRejectedValue(apiRefusal('Accès refusé', { status: 403 }))
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const toastSpy = vi.spyOn(toastManager, 'show')
    const onScenesChanged = vi.fn()
    const scenes = SCENES.map((s) => ({ ...s, capabilities: { can_read: true, can_edit: true, can_delete: true, is_owner: true } }))
    renderHome({ scenes, onScenesChanged })
    fireEvent.click(screen.getByRole('button', { name: 'Actions sur « Rencontre avec le forgeron itinérant »' }))
    fireEvent.click(screen.getByTestId('dialogue-list-context-delete'))
    await waitFor(() =>
      expect(toastSpy.mock.calls.some(([message, type]) => message === 'Suppression impossible : Accès refusé' && type === 'error')).toBe(true),
    )
    expect(onScenesChanged).not.toHaveBeenCalled()
    expect(screen.getAllByTestId('scene-home-item')).toHaveLength(SCENES.length)
    toastSpy.mockRestore()
    confirmSpy.mockRestore()
  })

  it('clic droit sur une ligne : même menu ; « Ouvrir » ouvre la scène ; ÉCHAP le ferme', () => {
    const { onOpenScene } = renderHome()
    const rows = screen.getAllByTestId('scene-home-row')
    fireEvent.contextMenu(rows[0])
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(rows[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ouvrir la scène' }))
    expect(onOpenScene).toHaveBeenCalledWith(SCENES[1])
  })

  it('« Exports ▾ » → journal d’export ; ÉCHAP le referme et rend le focus au bouton', async () => {
    renderHome()
    const exportsButton = screen.getByRole('button', { name: /Exports/ })
    fireEvent.click(exportsButton)
    fireEvent.click(screen.getByRole('menuitem', { name: "Journal d'export" }))
    const panel = screen.getByRole('dialog', { name: "Journal d'export" })
    expect(panel).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: "Journal d'export" })).toBeNull()
    expect(exportsButton).toHaveFocus()
  })

  it('« Exports ▾ » → options de téléchargement, titre, fermée au clic dehors et par « Fermer »', () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: /Exports/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Options de téléchargement' }))
    const dialog = screen.getByRole('dialog', { name: 'Options de téléchargement' })
    expect(within(dialog).getByRole('heading', { name: 'Options de téléchargement' })).toBeInTheDocument()
    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog', { name: 'Options de téléchargement' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Exports/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Options de téléchargement' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog', { name: 'Options de téléchargement' })).toBeNull()
  })

  it('téléphone : case et « ⋯ » de 44 px, « ⋯ » toujours visible', () => {
    renderHome({ compact: true })
    const more = screen.getAllByTestId('scene-home-item-menu')[0]
    expect(more.style.height).toBe('44px')
    expect(more.style.opacity).toBe('1')
    expect(screen.getAllByTestId('scene-home-item-check')[0].style.height).toBe('44px')
  })

  it('bureau : « ⋯ » de 24 px, visible au survol et au focus de la ligne', () => {
    renderHome()
    const row = screen.getAllByTestId('scene-home-row')[0]
    const more = within(row).getByTestId('scene-home-item-menu')
    expect(more.style.width).toBe('24px')
    expect(more.style.opacity).toBe('0')
    fireEvent.mouseEnter(row)
    expect(more.style.opacity).toBe('1')
    fireEvent.mouseLeave(row)
    expect(more.style.opacity).toBe('0')
    act(() => within(row).getByTestId('scene-home-item').focus())
    expect(more.style.opacity).toBe('1')
  })

  it('« Modifier « X »… » : formulaire prérempli ; enregistrer met la collection à jour, sans en créer', async () => {
    vi.mocked(collectionsAPI.listCollections).mockResolvedValue([COLLECTION])
    vi.mocked(collectionsAPI.updateCollection).mockResolvedValue({ ...COLLECTION, name: 'Acte Un' })
    useSceneHomeStore.getState().setFilters({ collectionId: 'c1' })
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const edit = (await within(select).findByRole('option', { name: 'Modifier « Acte I »…' })) as HTMLOptionElement
    fireEvent.change(select, { target: { value: edit.value } })
    const dialog = screen.getByRole('dialog', { name: 'Modifier la collection' })
    expect(within(dialog).getByTestId('collection-form-name')).toHaveValue('Acte I')
    fireEvent.change(within(dialog).getByTestId('collection-form-name'), { target: { value: 'Acte Un' } })
    fireEvent.click(within(dialog).getByTestId('collection-form-submit'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Modifier la collection' })).toBeNull())
    expect(collectionsAPI.updateCollection).toHaveBeenCalledWith('c1', { name: 'Acte Un', description: null, icon: null })
    expect(collectionsAPI.createCollection).not.toHaveBeenCalled()
  })

  it('confirmation de suppression : ÉCHAP annule, la collection reste, le focus revient au menu Collection', async () => {
    vi.mocked(collectionsAPI.listCollections).mockResolvedValue([COLLECTION])
    useSceneHomeStore.getState().setFilters({ collectionId: 'c1' })
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const remove = (await within(select).findByRole('option', { name: 'Supprimer « Acte I »…' })) as HTMLOptionElement
    act(() => select.focus())
    fireEvent.change(select, { target: { value: remove.value } })
    const confirm = screen.getByRole('alertdialog', { name: 'Supprimer la collection' })
    expect(confirm).toHaveAccessibleDescription('Supprimer « Acte I » ? Ses scènes ne seront pas supprimées.')
    expect(within(confirm).getByTestId('confirm-dialog-cancel')).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(collectionsAPI.deleteCollection).not.toHaveBeenCalled()
    expect(useSceneHomeStore.getState().filters.collectionId).toBe('c1')
    expect(select).toHaveFocus()
  })

  it('formulaire de collection : ÉCHAP le ferme et rend le focus au menu Collection', async () => {
    renderHome()
    const select = screen.getByRole('combobox', { name: 'Collection' })
    const create = (await within(select).findByRole('option', { name: 'Nouvelle collection…' })) as HTMLOptionElement
    act(() => select.focus())
    fireEvent.change(select, { target: { value: create.value } })
    expect(screen.getByTestId('collection-form-name')).toHaveFocus()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Nouvelle collection' })).toBeNull()
    expect(select).toHaveFocus()
  })

  it('↵ ne reprend aucune scène tant qu’une fenêtre modale est ouverte', () => {
    storeResume()
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    fireEvent.click(screen.getByRole('button', { name: /Exports/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: "Journal d'export" }))
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).not.toHaveBeenCalled()
  })

  it('touche menu sur une ligne : le focus entre dans le menu et revient à la ligne', () => {
    renderHome()
    const item = screen.getAllByTestId('scene-home-item')[0]
    act(() => item.focus())
    fireEvent.keyDown(item, { key: 'ContextMenu' })
    fireEvent.contextMenu(item)
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')[0]).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(item).toHaveFocus()
  })

  it('« ⋯ » de la ligne au menu ouvert : le referme', () => {
    renderHome()
    const more = screen.getAllByTestId('scene-home-item-menu')[0]
    fireEvent.click(more)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.click(more)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('scène supprimée depuis « ⋯ » : le focus va à la première scène, pas à la page', async () => {
    vi.mocked(unityDialoguesAPI.deleteUnityDialogue).mockResolvedValue(undefined as never)
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const deletable = SCENES.map((s) => ({
      ...s,
      capabilities: { can_read: true, can_edit: true, can_delete: true, is_owner: true },
    }))
    function Harness() {
      const [scenes, setScenes] = useState(deletable)
      return (
        <SceneHome
          scenes={scenes}
          isLoading={false}
          loadFailure={null}
          onRetryLoad={vi.fn()}
          creating={false}
          createError={null}
          onOpenScene={vi.fn()}
          canWrite
          onScenesChanged={async () => setScenes((list) => list.filter((s) => s.filename !== 'forgeron.json'))}
        />
      )
    }
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Harness />
        </QueryClientProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actions sur « Rencontre avec le forgeron itinérant »' }))
    fireEvent.click(screen.getByTestId('dialogue-list-context-delete'))
    await waitFor(() => expect(screen.getAllByTestId('scene-home-item')).toHaveLength(3))
    await waitFor(() => expect(screen.getAllByTestId('scene-home-item')[0]).toHaveFocus())
    confirmSpy.mockRestore()
  })
})

describe('SceneHome — vue Couvertures (20.20 lot C)', () => {
  const SCENE_ENTRY = 'a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1'
  const PLACE_ENTRY = 'b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2'
  const GRISH_ENTRY = 'c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3'
  const ILLUSTRATED: UnityDialogueMetadata = {
    ...FORGERON,
    place_name: 'Caravane-atelier',
    place_tint: 'braise',
    place_entry_id: PLACE_ENTRY,
    scene_entry_id: SCENE_ENTRY,
    cast: [
      { name: "Grish T'vok", role: 'npc', entry_id: GRISH_ENTRY },
      { name: 'Uresaïr', role: 'pc', entry_id: null },
    ],
  }

  function withAmbiance(ambiance: 'pleine' | 'reduite' | 'aucune') {
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance } })
    // Le démontage du test précédent peut encore relire l'index (Pleine par défaut) : on repart de zéro.
    gddImageApi.getGddImageIndex.mockClear()
    gddImageApi.getGddImageBlob.mockClear()
  }

  afterEach(() => {
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
  })

  it('Couvertures par défaut ; LISTE bascule, gardée sur ce poste', () => {
    renderHome()
    const group = screen.getByRole('group', { name: 'Affichage' })
    expect(within(group).getByRole('button', { name: 'COUVERTURES' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('list', { name: 'Toutes les scènes' })).toHaveAttribute('data-view', 'couvertures')
    expect(screen.getAllByTestId('scene-home-row')[0]).toHaveAttribute('data-view', 'couvertures')

    fireEvent.click(within(group).getByRole('button', { name: 'LISTE' }))
    expect(within(group).getByRole('button', { name: 'LISTE' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('list', { name: 'Toutes les scènes' })).toHaveAttribute('data-view', 'liste')
    expect(window.localStorage.getItem('dialogueGenerator.sceneHomeView')).toBe('liste')
    resetSceneHomeStore()
    expect(useSceneHomeStore.getState().view).toBe('liste')
  })

  it('carte : mêmes gestes que la ligne (ouvrir, case, menu, clic droit)', () => {
    const { onOpenScene } = renderHome()
    const cards = screen.getAllByTestId('scene-home-row')
    expect(cards).toHaveLength(4)
    const first = cards[0]
    expect(within(first).getByTestId('scene-home-title')).toHaveTextContent('Rencontre avec le forgeron itinérant')

    fireEvent.click(within(first).getByTestId('scene-home-item'))
    expect(onOpenScene).toHaveBeenCalledWith(SCENES[1])

    fireEvent.click(within(first).getByTestId('scene-home-item-checkbox'))
    expect(screen.getByText('1 SÉLECTIONNÉE')).toBeInTheDocument()

    fireEvent.click(within(first).getByTestId('scene-home-item-menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })

    fireEvent.contextMenu(cards[1], { clientX: 10, clientY: 10 })
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('carte : extrait, visages nommés, comptes puis suites et date', () => {
    renderHome({ scenes: [FORGERON] })
    const card = screen.getByTestId('scene-home-row')
    expect(within(card).getByTestId('scene-home-excerpt')).toHaveTextContent('« Ah. Une présence')
    // Étiré à la rangée de la grille, il montrait le haut d'une troisième ligne.
    expect(within(card).getByTestId('scene-home-excerpt')).toHaveStyle({ alignSelf: 'start' })
    const cast = within(card).getByRole('group', { name: 'Distribution' })
    expect(within(cast).getByRole('img', { name: "Grish T'vok, PNJ" })).toHaveTextContent('GT')
    expect(within(cast).getByRole('img', { name: 'Uresaïr, PJ' })).toBeInTheDocument()
    expect(within(card).getByTestId('scene-home-counts')).toHaveTextContent('19 RÉPLIQUES · 2 À VALIDER')
    expect(within(card).getByTestId('scene-home-meta')).toHaveTextContent(
      /^1 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE /,
    )
  })

  it('Pleine : illustration de la fiche Scène, lue en blob ; libellé du lieu en bas', async () => {
    withAmbiance('pleine')
    gddImageApi.getGddImageIndex.mockResolvedValue({ [SCENE_ENTRY]: { version: 'v1', source: 'manual' } })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:couverture')
    try {
      renderHome({ scenes: [ILLUSTRATED] })
      const cover = screen.getByTestId('scene-cover')
      await waitFor(() => expect(cover).toHaveAttribute('data-kind', 'illustration'))
      await waitFor(() => expect(within(cover).getByTestId('scene-cover-illustration')).toHaveAttribute('src', 'blob:couverture'))
      expect(gddImageApi.getGddImageBlob).toHaveBeenCalledWith(SCENE_ENTRY, 'cover', 'v1')
      expect(within(cover).getByTestId('scene-cover-label')).toHaveTextContent('CARAVANE-ATELIER')
    } finally {
      createObjectURL.mockRestore()
    }
  })

  it('Pleine : sans image de scène ni de lieu, portrait du PNJ ; sans rien, ses initiales', async () => {
    withAmbiance('pleine')
    gddImageApi.getGddImageIndex.mockResolvedValue({ [GRISH_ENTRY]: { version: 'v3', source: 'notion' } })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:portrait')
    try {
      renderHome({
        scenes: [ILLUSTRATED, { ...SCENES[0], cast: [{ name: 'Zaehria', role: 'npc', entry_id: null }] }],
      })
      const [illustrated, bare] = screen.getAllByTestId('scene-cover')
      await waitFor(() => expect(illustrated).toHaveAttribute('data-kind', 'portrait'))
      await waitFor(() => expect(within(illustrated).getByTestId('scene-cover-portrait')).toHaveAttribute('alt', "Grish T'vok"))
      expect(bare).toHaveAttribute('data-kind', 'initials')
      expect(within(bare).getByTestId('scene-cover-initials')).toHaveTextContent('Z')
      // Sans lieu : initiales en pointillé, ce qui manque est dit.
      expect(within(bare).getByTestId('scene-cover-initials')).toHaveAttribute('data-dashed', 'true')
      expect(within(bare).getByTestId('scene-cover-label')).toHaveTextContent('LIEU ET PORTRAIT À RENSEIGNER')
    } finally {
      createObjectURL.mockRestore()
    }
  })

  it('Invité, scène sans lieu ni portrait : la couverture ne lui dit pas ce qu’il reste à renseigner', () => {
    withAmbiance('pleine')
    renderHome({ ...AS_GUEST, scenes: [SCENES[0]] })
    expect(screen.getByTestId('scene-cover')).toHaveAttribute('data-kind', 'initials')
    expect(screen.queryByTestId('scene-cover-label')).toBeNull()
  })

  it('Réduite : teinte et initiales, aucune requête d’image', () => {
    withAmbiance('reduite')
    renderHome({ scenes: [ILLUSTRATED] })
    const cover = screen.getByTestId('scene-cover')
    expect(cover).toHaveAttribute('data-kind', 'initials')
    expect(cover).toHaveAttribute('data-tint', 'braise')
    expect(within(cover).getByTestId('scene-cover-initials')).toHaveTextContent('GT')
    expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
    expect(gddImageApi.getGddImageBlob).not.toHaveBeenCalled()
  })

  it('Aucune : cartes sans couverture, page sans lavis', () => {
    withAmbiance('aucune')
    storeResume()
    renderHome({ scenes: [ILLUSTRATED] })
    expect(screen.queryByTestId('scene-cover')).toBeNull()
    expect(screen.getByTestId('scene-home-item')).toHaveStyle({ gridTemplateRows: 'auto' })
    expect(screen.getByTestId('scene-home').style.background).toBe('')
    const resume = screen.getByTestId('scene-home-resume')
    expect(resume).toHaveStyle({ gridTemplateColumns: 'minmax(0, 1fr)' })
    // Écran du board `Main` : ni teinte, ni point, libellé en texte secondaire.
    expect(resume).not.toHaveAttribute('data-tint')
    expect(within(resume).queryByTestId('scene-home-resume-dot')).toBeNull()
    expect(within(resume).getByTestId('scene-home-resume-label').parentElement?.style.color).toBe(redesignText.secondary)
    expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
  })

  it('titre et filtres restent en place au-dessus de la zone qui défile, REPRENDRE défile avec la liste', () => {
    storeResume()
    renderHome({ scenes: [ILLUSTRATED] })
    const scroll = screen.getByTestId('scene-home-scroll')
    const filters = screen.getByTestId('scene-home-filters')
    expect(scroll).toHaveStyle({ overflowY: 'auto' })
    expect(scroll).toContainElement(screen.getByTestId('scene-home-resume'))
    expect(scroll).toContainElement(screen.getByRole('list', { name: 'Toutes les scènes' }))
    expect(scroll).not.toContainElement(filters)
    expect(scroll).not.toContainElement(screen.getByRole('heading', { name: 'Scènes' }))
    expect(filters.compareDocumentPosition(scroll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('au téléphone, toute la page défile et la barre de sélection reste en haut', () => {
    renderHome({ scenes: [ILLUSTRATED], compact: true })
    expect(screen.getByTestId('scene-home')).toHaveStyle({ overflowY: 'auto' })
    expect(screen.getByTestId('scene-home-scroll').style.overflowY).toBe('')
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByTestId('scene-home-selection').parentElement).toHaveStyle({ position: 'sticky', top: '0px' })
  })

  it('un filtre actif laisse la place aux résultats : REPRENDRE masqué, ↵ ne reprend plus', () => {
    storeResume()
    const { onResumeScene } = renderHome({ scenes: [ILLUSTRATED] })
    const search = screen.getByTestId('scene-home-search')
    fireEvent.change(search, { target: { value: 'forgeron' } })
    expect(screen.queryByTestId('scene-home-resume')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).not.toHaveBeenCalled()
    fireEvent.change(search, { target: { value: '' } })
    expect(screen.getByTestId('scene-home-resume')).toBeInTheDocument()
  })

  it('REPRENDRE : carte teintée du lieu, couverture, position ; clic et ↵ reprennent', () => {
    withAmbiance('reduite')
    storeResume({ at: new Date(2026, 11, 11, 11, 24).toISOString() })
    const { onResumeScene } = renderHome({ scenes: [ILLUSTRATED] })
    const card = screen.getByTestId('scene-home-resume')
    expect(card).toHaveAttribute('data-view', 'couvertures')
    expect(card).toHaveAttribute('data-tint', 'braise')
    expect(within(card).getByTestId('scene-home-resume-dot')).toBeInTheDocument()
    expect(card.style.background).toContain('--dg-ambiance-braise-wash')
    expect(card).toHaveTextContent('REPRENDRE · CARAVANE-ATELIER')
    expect(card).toHaveTextContent('Rencontre avec le forgeron itinérant')
    expect(card).toHaveTextContent('réponse 01 · Réussite, suite à écrire')
    expect(card).toHaveTextContent(/LAISSÉE (À|LE \d\d\/\d\d(\/\d{4})? À) 11:24/)
    expect(within(card).getByTestId('scene-cover')).toHaveAttribute('data-kind', 'initials')
    // Lavis de page : la teinte de la scène à reprendre.
    expect(screen.getByTestId('scene-home').style.background).toContain('--dg-ambiance-braise-wash')

    fireEvent.click(card)
    expect(onResumeScene).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).toHaveBeenCalledTimes(2)
  })

  it('téléphone : une carte par rangée, la reprise reste la ligne', () => {
    storeResume()
    renderHome({ scenes: [ILLUSTRATED, SCENES[0]], compact: true })
    expect(screen.getByRole('list', { name: 'Toutes les scènes' })).toHaveStyle({
      gridTemplateColumns: 'repeat(1, minmax(0, 1fr))',
    })
    expect(screen.getByTestId('scene-home-resume')).not.toHaveAttribute('data-view')
    expect(screen.getByTestId('scene-home-resume')).toHaveStyle({ flexWrap: 'wrap' })
  })
})
