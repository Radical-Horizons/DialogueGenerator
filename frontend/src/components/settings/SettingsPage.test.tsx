/**
 * Écran Réglages (story 20.27, lot A) : une fonction déplacée de l'ancienne modale Options par
 * test, la matrice du quota, la section lue dans l'URL. Lot C : la matrice des
 * réglages de génération des scènes.
 */
import { expectInactive } from '../../testFixtures/inactiveAction'
import { SAMPLE_LISTING } from '../../testFixtures/sampleListing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import * as authAPI from '../../api/auth'
import { useAuthStore } from '../../store/authStore'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useLLMStore } from '../../store/llmStore'
import { GENERAL_SHORTCUTS } from '../../utils/generalShortcuts'
import { toastManager } from '../../store/toastStore'

vi.mock('../../api/costs', () => ({ getBudget: vi.fn(), updateBudget: vi.fn(), updateTeamQuota: vi.fn() }))
vi.mock('../../api/gddFiches', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/gddFiches')>()
  return { ...actual, listGddFiches: vi.fn() }
})
vi.mock('../../api/gddNotionSync', () => ({
  GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY: ['gdd-full-sync-checkpoint'],
  getGddFullSyncCheckpoint: vi.fn(),
}))
vi.mock('../../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
  invalidateContextFieldsCache: vi.fn().mockResolvedValue(undefined),
  getDefaultSystemPrompt: vi.fn().mockResolvedValue({ prompt: 'PROMPT DU SERVEUR' }),
}))
vi.mock('../../api/serverHealth', () => ({ SERVER_HEALTH_QUERY_KEY: ['server-health'], getServerProblems: vi.fn() }))
vi.mock('../../api/userSettings', () => ({
  getAllUserSettings: vi.fn().mockResolvedValue({}),
  putUserSettingsNamespace: vi.fn(),
}))
vi.mock('../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../api/sceneBackups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/sceneBackups')>()),
  getSceneBackups: vi.fn(),
}))
vi.mock('../layout/AccountMenu', () => ({ AccountMenu: () => null }))
vi.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => true }))
vi.mock('../generation/GddNotionSyncSection', () => ({
  GddNotionSyncSection: () => <div>Synchronisation GDD (Notion)</div>,
}))
vi.mock('../generation/ContextFieldSelector', () => ({
  ContextFieldSelector: ({ elementType, showOnlyEssential }: { elementType: string; showOnlyEssential: boolean }) => (
    <div data-testid={`field-selector-${showOnlyEssential ? 'metadata' : 'context'}`}>{elementType}</div>
  ),
}))
vi.mock('../generation/VocabularyGuidesTab', () => ({ VocabularyGuidesTab: () => <div>Vocabulaire Alteir</div> }))
vi.mock('../generation/PromptsTab', () => ({ PromptsTab: () => <div>Prompts système</div> }))
vi.mock('../usage/UsageDashboard', () => ({ UsageDashboard: () => <div>Tableau d’usage</div> }))
vi.mock('../usage/GenerationLogsPanel', () => ({
  GenerationLogsPanel: ({ dialogueId }: { dialogueId: string }) => <div data-testid="logs-panel">{dialogueId}</div>,
}))
vi.mock('../auth/ChangePasswordModal', () => ({
  ChangePasswordModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" aria-label="Mot de passe" /> : null),
}))

import { getBudget, updateBudget } from '../../api/costs'
import { getServerProblems } from '../../api/serverHealth'
import { listGddFiches } from '../../api/gddFiches'
import { getGddFullSyncCheckpoint } from '../../api/gddNotionSync'
import { invalidateContextFieldsCache } from '../../api/config'
import { listUnityDialogues } from '../../api/unityDialogues'
import { getSceneBackups } from '../../api/sceneBackups'
import { putUserSettingsNamespace } from '../../api/userSettings'
import { defaultGameRules } from '../../utils/defaultGameRules'
import { useGraphStore } from '../../store/graphStore'
import { useSceneGenerationSettingsStore } from '../../store/sceneGenerationSettingsStore'
import { defaultSceneGenerationSettings } from '../../utils/sceneGenerationSettings'
import { SettingsPage } from './SettingsPage'
import { apiRefusal } from '../../testFixtures/apiErrors'

const BUDGET = { quota: 100, amount: 10, remaining: 90, percentage: 10, own_quota: true, team_quota: 20 }
const CHECKPOINT = {
  resumable: false,
  checkpoint_status: 'none',
  checkpoint_file_present: false,
  orphan_staging_runs: 0,
  message: '',
  staging_run_name: '',
  archive_rel: '',
  sources_total: 0,
  sources_completed: 0,
  completed_category_files: [] as string[],
  eligible_category_files: [] as string[],
}

const MODELS = [
  { api_identifier: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', client_type: 'openai' as const },
  { api_identifier: 'gpt-6-luna', display_name: 'GPT-6 Luna', client_type: 'openai' as const },
]

const contextActions = {
  resetToDefault: vi.fn(),
  getPreview: vi.fn(),
  loadDefaultConfig: vi.fn(),
  detectFields: vi.fn(),
  loadSuggestions: vi.fn(),
  selectAllFields: vi.fn(),
  selectEssentialFields: vi.fn(),
  selectEssentialMetadataFields: vi.fn(),
}

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderPage(url = '/reglages') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/reglages" element={<SettingsPage />} />
          <Route path="*" element={<div>ailleurs</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function setUser(role: 'writer' | 'admin', is_active = true) {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: '1', username: 'marc', role, is_active } as never,
    logout: vi.fn().mockResolvedValue(undefined),
  })
}

const location = () => screen.getByTestId('location').textContent
const saveState = () => screen.getByTestId('settings-save-state')

beforeEach(() => {
  vi.mocked(getServerProblems).mockResolvedValue([])
  vi.mocked(getBudget).mockResolvedValue(BUDGET)
  vi.mocked(updateBudget).mockImplementation(async (quota) => ({ ...BUDGET, quota: quota ?? BUDGET.team_quota }))
  vi.mocked(listGddFiches).mockResolvedValue({ total: 333, categories: [] })
  vi.mocked(getGddFullSyncCheckpoint).mockResolvedValue(CHECKPOINT)
  vi.mocked(listUnityDialogues).mockResolvedValue({
    dialogues: [{ filename: 'forgeron.json', file_path: '', size_bytes: 0, modified_time: '2026-12-02T09:00:00', title: 'Le forgeron' }],
    total: 1, sample: SAMPLE_LISTING,
  })
  contextActions.loadDefaultConfig.mockResolvedValue(undefined)
  contextActions.detectFields.mockResolvedValue(undefined)
  contextActions.loadSuggestions.mockResolvedValue(undefined)
  contextActions.getPreview.mockResolvedValue({ preview: 'PERSONNAGE : Grish', tokens: 1234 })
  useContextConfigStore.setState({ ...contextActions, organization: 'default', fieldErrors: {} })
  useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS, loadModels: vi.fn().mockResolvedValue(undefined) })
  vi.mocked(putUserSettingsNamespace).mockImplementation(async (_namespace, settings) => settings)
  useSceneGenerationSettingsStore.setState({ settings: defaultSceneGenerationSettings() })
  useGraphStore.getState().resetGraph()
  localStorage.removeItem('dialogueGenerator.sceneGeneration.v1')
  setUser('writer')
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('SettingsPage — coque et sections (story 20.27)', () => {
  it('sans section : Modèles et budget, fil d’Ariane, colonne du board, aucun bouton Enregistrer ni Appliquer', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Modèles et budget' })).toBeInTheDocument()
    expect(screen.getByTestId('settings-breadcrumb-section')).toHaveTextContent('Modèles et budget')
    const nav = screen.getByRole('navigation', { name: 'Réglages' })
    expect(within(nav).getAllByRole('link').map((l) => l.querySelector('span')?.textContent)).toEqual([
      'Apparence',
      'Modèles et budget',
      'Notion et GDD',
      'Sauvegardes',
      'Raccourcis',
      'Compte',
    ])
    expect(screen.getByTestId('settings-nav-modeles')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('button', { name: /Appliquer|Enregistrer|Sauvegarder/ })).toBeNull()
    const around = within(screen.getByRole('navigation', { name: 'Autour des scènes' })).getAllByRole('link')
    expect(around[0]).toHaveTextContent('‹ Toutes les scènes')
    expect(around[0]).toHaveAttribute('href', '/scene')
    expect(around.at(-2)).toHaveTextContent('Réglages')
    expect(around.at(-1)).toHaveTextContent('Aide')
    expect(around.at(-1)).toHaveAttribute('href', '/aide')
    expect(screen.getByTestId('app-nav-profils')).toHaveTextContent("Profils d'auteur")
    expect(screen.getByTestId('app-nav-profils')).toHaveAttribute('href', '/profils?section=voix')
    expect(screen.getAllByRole('link', { current: 'page' })).toEqual([
      screen.getByTestId('settings-nav-modeles'),
      screen.getByTestId('app-nav-reglages'),
    ])
  })

  it('palette : « Profils d’auteur » mène à /profils?section=voix', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Modèles et budget' })
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const commands = within(await screen.findByRole('group', { name: 'COMMANDES' }))
    fireEvent.click(commands.getByText("Profils d'auteur"))
    await waitFor(() => expect(location()).toBe('/profils?section=voix'))
  })

  it('section inconnue : Modèles et budget', async () => {
    renderPage('/reglages?section=zz')
    expect(await screen.findByRole('heading', { level: 1, name: 'Modèles et budget' })).toBeInTheDocument()
  })

  it('la section se choisit par l’URL', async () => {
    renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Modèles et budget' })
    fireEvent.click(screen.getByTestId('settings-nav-notion'))
    expect(location()).toBe('/reglages?section=notion')
    expect(screen.getByRole('heading', { level: 1, name: 'Notion et GDD' })).toBeInTheDocument()
    expect(screen.getByTestId('settings-nav-notion')).toHaveAttribute('aria-current', 'page')
  })

  it('sous-titres mono : nom du modèle, nombre de fiches', async () => {
    renderPage()
    expect(screen.getByTestId('settings-nav-modeles-sub')).toHaveTextContent('GPT-6.2 SOL')
    expect(await screen.findByTestId('settings-nav-notion-sub')).toHaveTextContent('333 FICHES')
  })
})

describe('SettingsPage — Modèles et budget', () => {
  it('catalogue absent sur le serveur : dit en tête de section', async () => {
    vi.mocked(getServerProblems).mockResolvedValue(['Catalogue des traits absent, vide ou illisible'])
    renderPage()
    const alert = await screen.findByText('Catalogue des traits absent, vide ou illisible. Prévenir l’administrateur.')
    expect(alert.closest('[role="alert"]')).toHaveTextContent('Problème sur le serveur')
  })

  beforeEach(() => setUser('admin'))

  it('modèle par défaut : celui du store (MODÈLE de la barre d’état), gardé', async () => {
    renderPage()
    const select = await screen.findByLabelText('Modèle par défaut')
    fireEvent.change(select, { target: { value: 'gpt-6-luna' } })
    expect(useLLMStore.getState().model).toBe('gpt-6-luna')
    expect(localStorage.getItem('llm-model')).toBe('gpt-6-luna')
    expect(screen.getByTestId('settings-nav-modeles-sub')).toHaveTextContent('GPT-6 LUNA')
  })

  it('quota valide : un PUT 800 ms après la dernière frappe, ENREGISTRÉ · HH:MM', async () => {
    renderPage()
    const input = await screen.findByLabelText(/Quota mensuel/i)
    fireEvent.change(input, { target: { value: '25' } })
    expect(updateBudget).not.toHaveBeenCalled()
    await waitFor(() => expect(saveState()).toHaveTextContent(/^ENREGISTRÉ · \d{2}:\d{2}$/), { timeout: 2000 })
    expect(updateBudget).toHaveBeenCalledTimes(1)
    expect(updateBudget).toHaveBeenCalledWith(25)
  })

  it.each(['-3', '0.001'])('quota invalide %s : dit en place, aucun envoi', async (value) => {
    renderPage()
    const input = await screen.findByLabelText(/Quota mensuel/i)
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
    expect(input).toHaveAccessibleDescription(/quota/i)
    expect(saveState()).toHaveTextContent(/^NON ENREGISTRÉ · /)
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(updateBudget).not.toHaveBeenCalled()
  })

  it('quota inchangé : blur sans envoi', async () => {
    renderPage()
    const input = await screen.findByLabelText(/Quota mensuel/i)
    fireEvent.focus(input)
    fireEvent.blur(input)
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(updateBudget).not.toHaveBeenCalled()
    expect(saveState()).toHaveTextContent(/^ENREGISTRÉ$/)
  })

  it('échec de l’API : NON ENREGISTRÉ avec la raison, valeur gardée', async () => {
    vi.mocked(updateBudget).mockRejectedValue(apiRefusal('Serveur indisponible'))
    renderPage()
    const input = await screen.findByLabelText(/Quota mensuel/i)
    fireEvent.change(input, { target: { value: '25' } })
    fireEvent.blur(input)
    await waitFor(() => expect(saveState()).toHaveTextContent('NON ENREGISTRÉ · Serveur indisponible'))
    expect(input).toHaveValue(25)
  })

  it('organisation du prompt : enregistrée dans le store', async () => {
    renderPage()
    fireEvent.change(await screen.findByRole('combobox', { name: /Mode d.organisation/i }), { target: { value: 'narrative' } })
    expect(useContextConfigStore.getState().organization).toBe('narrative')
  })

  const openScene = () =>
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Le forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Ah.' }] },
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { speaker: 'Grish', line: 'Ah.' } }],
      edges: [],
      selectedNodeId: null,
      scene: {
        npcs: [{ name: 'Grish', entryId: 'grish' }],
        pc: { name: 'Uresaïr', entryId: 'uresair' },
        place: { name: 'La Forge', entryId: 'forge' },
        linkedEntries: [
          { category: 'items', name: 'Anneau', mode: 'excerpt', entryId: null },
          { category: 'chapters', name: 'Le seuil', entryId: null },
        ],
        brief: '',
      },
    })

  it('prévisualisation du contexte : fiches de la scène ouverte, tokens en mono et texte', async () => {
    openScene()
    renderPage()
    expect(await screen.findByText(/Le forgeron/, { selector: 'p' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Prévisualiser le contexte' }))
    expect(await screen.findByText('PERSONNAGE : Grish')).toBeInTheDocument()
    expect(screen.getByTestId('settings-preview-tokens')).toHaveTextContent('1234')
    expect(contextActions.getPreview).toHaveBeenCalledWith(
      {
        characters: ['Grish', 'Uresaïr'],
        locations: ['La Forge'],
        items: ['Anneau'],
        species: [],
        communities: [],
        narrative_structures: [],
        chapters: ['Le seuil'],
        scenes: [],
      },
      '',
      70000,
    )
  })

  it('prévisualisation sans scène ouverte : dit, rien n’est demandé', async () => {
    renderPage()
    expect(await screen.findByText(/Aucune scène ouverte : ouvrir une scène/)).toBeInTheDocument()
    expectInactive(screen.getByRole('button', { name: 'Prévisualiser le contexte' }), 'Aucune scène ouverte.')
    expect(contextActions.getPreview).not.toHaveBeenCalled()
  })

  it('prévisualisation refusée : dite en place', async () => {
    openScene()
    contextActions.getPreview.mockRejectedValue(apiRefusal('Serveur indisponible'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Prévisualiser le contexte' }))
    expect(await screen.findByText('Prévisualisation impossible : serveur indisponible.')).toBeInTheDocument()
  })

  it('Prompts, Usage IA et Logs : présents ; un dialogue choisi ouvre ses logs', async () => {
    renderPage()
    expect(await screen.findByText('Prompts système')).toBeInTheDocument()
    expect(screen.getByText('Tableau d’usage')).toBeInTheDocument()
    const select = screen.getByLabelText('Scène :')
    await screen.findByRole('option', { name: 'Le forgeron' })
    fireEvent.change(select, { target: { value: 'forgeron.json' } })
    expect(screen.getByTestId('logs-panel')).toHaveTextContent('forgeron.json')
  })

  it('charge la configuration par défaut des champs', async () => {
    renderPage()
    await waitFor(() => expect(contextActions.loadDefaultConfig).toHaveBeenCalled())
  })
})

describe('SettingsPage — Notion et GDD', () => {
  it('Notion, Contexte, Métadonnées, Vocabulaire', async () => {
    renderPage('/reglages?section=notion')
    expect(await screen.findByText('Synchronisation GDD (Notion)')).toBeInTheDocument()
    expect(screen.getByTestId('field-selector-context')).toHaveTextContent('character')
    expect(screen.getByTestId('field-selector-metadata')).toHaveTextContent('character')
    expect(screen.getByText('Vocabulaire Alteir')).toBeInTheDocument()
    expect(screen.queryByTestId('settings-notion-resume')).toBeNull()
  })

  it('champs non détectés : les types en échec sont nommés dans chaque bloc, « Réessayer » relit', async () => {
    useContextConfigStore.setState({ fieldErrors: { location: 'Cause.', item: 'Cause.' } })
    renderPage('/reglages?section=notion')
    const failures = await screen.findAllByText('Champs non détectés : Lieux, Objets.')
    expect(failures).toHaveLength(2)
    contextActions.detectFields.mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: 'Réessayer' })[0])
    await waitFor(() => expect(contextActions.detectFields.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['location', 'item'])))
  })

  it('sync reprenable : REPRISE dans la colonne et bannière dans le bloc Notion', async () => {
    setUser('admin')
    vi.mocked(getGddFullSyncCheckpoint).mockResolvedValue({ ...CHECKPOINT, resumable: true, checkpoint_status: 'resumable' })
    renderPage('/reglages?section=notion')
    expect(await screen.findByTestId('settings-notion-resume')).toHaveTextContent('Reprendre la synchronisation')
    expect(screen.getByTestId('settings-nav-notion-sub')).toHaveTextContent('REPRISE')
  })

  it("un auteur n'est pas invité à reprendre une sync qu'il ne peut pas lancer", async () => {
    setUser('writer')
    vi.mocked(getGddFullSyncCheckpoint).mockResolvedValue({ ...CHECKPOINT, resumable: true, checkpoint_status: 'resumable' })
    renderPage('/reglages?section=notion')
    await waitFor(() => expect(screen.getByTestId('settings-nav-notion-sub')).toHaveTextContent('333 FICHES'))
    expect(screen.queryByTestId('settings-notion-resume')).toBeNull()
  })

  it('Contexte : type de fiche, détection de tous les champs, essentiels et tout sélectionner', async () => {
    renderPage('/reglages?section=notion')
    const context = await screen.findByTestId('settings-block-context')
    fireEvent.change(within(context).getByLabelText(/Type de fiche/), { target: { value: 'location' } })
    expect(screen.getByTestId('field-selector-context')).toHaveTextContent('location')
    fireEvent.click(within(context).getByRole('button', { name: 'Sélectionner les essentiels' }))
    expect(contextActions.selectEssentialFields).toHaveBeenCalledWith('location')
    fireEvent.click(within(context).getByRole('button', { name: 'Tout sélectionner' }))
    expect(contextActions.selectAllFields).toHaveBeenCalledWith('location')
    fireEvent.click(within(context).getByRole('button', { name: 'Détecter automatiquement tous les champs' }))
    await waitFor(() => expect(contextActions.loadSuggestions).toHaveBeenCalledTimes(5))
    expect(invalidateContextFieldsCache).toHaveBeenCalled()
    expect(contextActions.detectFields).toHaveBeenCalledWith('community')
  })

  it('Métadonnées : « Sélectionner essentiels » choisit les métadonnées essentielles', async () => {
    renderPage('/reglages?section=notion')
    const metadata = await screen.findByTestId('settings-block-metadata')
    fireEvent.click(within(metadata).getByRole('button', { name: 'Sélectionner les essentiels' }))
    expect(contextActions.selectEssentialMetadataFields).toHaveBeenCalledWith('character')
  })

  it('Réinitialiser : configuration par défaut, sans quitter l’écran', async () => {
    renderPage('/reglages?section=notion')
    fireEvent.click(await screen.findByRole('button', { name: 'Réinitialiser' }))
    expect(contextActions.resetToDefault).toHaveBeenCalledTimes(1)
    expect(screen.getByText('CONFIGURATION PAR DÉFAUT RÉTABLIE')).toBeInTheDocument()
    expect(location()).toBe('/reglages?section=notion')
  })
})

describe('SettingsPage — Raccourcis et Compte', () => {
  it('Raccourcis : la table GENERAL_SHORTCUTS, en CTRL', async () => {
    renderPage('/reglages?section=raccourcis')
    const rows = await screen.findAllByTestId('settings-shortcut')
    expect(rows).toHaveLength(GENERAL_SHORTCUTS.length)
    const settingsRow = rows.find((row) => row.textContent?.startsWith('CTRL+,'))
    expect(settingsRow).toHaveTextContent('Ouvrir les réglages')
    const keys = rows.map((row) => row.querySelector('kbd')?.textContent)
    expect(keys).toEqual(expect.arrayContaining(['ÉCHAP', 'MAJ+TAB', 'ENTRÉE', 'CTRL+ENTRÉE', 'CTRL+K']))
    expect(keys).not.toContain('ESCAPE')
    expect(screen.queryByText(/⌘/)).toBeNull()
  })

  it('Compte : identifiant, mot de passe, Déconnexion ; pas d’Administration pour un écrivain', async () => {
    renderPage('/reglages?section=compte')
    expect(await screen.findByTestId('settings-username')).toHaveTextContent('marc')
    fireEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
    expect(screen.getByRole('dialog', { name: 'Mot de passe' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }))
    expect(useAuthStore.getState().logout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull()
  })

  it('« Se déconnecter de tous les appareils » ferme les sessions au serveur, puis celle-ci', async () => {
    const everywhere = vi.spyOn(authAPI, 'logoutEverywhere').mockResolvedValue(undefined)
    renderPage('/reglages?section=compte')
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter de tous les appareils' }))
    await waitFor(() => expect(useAuthStore.getState().logout).toHaveBeenCalledTimes(1))
    expect(everywhere).toHaveBeenCalledTimes(1)
  })

  it('« Se déconnecter de tous les appareils » refusé par le serveur : la session reste ouverte et le dit', async () => {
    vi.spyOn(authAPI, 'logoutEverywhere').mockRejectedValue(new Error('panne'))
    const toast = vi.spyOn(toastManager, 'show')
    renderPage('/reglages?section=compte')
    const button = await screen.findByRole('button', { name: 'Se déconnecter de tous les appareils' })
    fireEvent.click(button)
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), 'error'))
    expect(useAuthStore.getState().logout).not.toHaveBeenCalled()
    expect(button).toBeEnabled()
  })

  it('Administration : seulement pour l’admin actif', async () => {
    setUser('admin')
    const view = renderPage('/reglages?section=compte')
    expect(await screen.findByRole('link', { name: 'Administration' })).toHaveAttribute('href', '/admin')
    view.unmount()

    setUser('admin', false)
    renderPage('/reglages?section=compte')
    await screen.findByTestId('settings-username')
    expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull()
  })
})

describe('SettingsPage — génération des scènes (story 20.27 lot C)', () => {
  const scenePut = () =>
    vi.mocked(putUserSettingsNamespace).mock.calls.map(
      ([namespace, settings]) => [namespace, (settings as Record<string, unknown>).scene_generation],
    )

  it('règles modifiées : une préférence écrite 800 ms après la dernière frappe, ENREGISTRÉ', async () => {
    renderPage()
    const rules = await screen.findByLabelText('Règles du jeu')
    expect(rules).toHaveValue(defaultGameRules)
    fireEvent.change(rules, { target: { value: 'Une' } })
    fireEvent.change(rules, { target: { value: 'Une règle maison.' } })
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
    await waitFor(() => expect(saveState()).toHaveTextContent(/^ENREGISTRÉ · \d{2}:\d{2}$/), { timeout: 2000 })
    expect(scenePut()).toEqual([
      [
        'generation',
        {
          game_rules: 'Une règle maison.',
          system_prompt: null,
          choices: { mode: 'free' },
          max_completion_tokens: null,
          intent_notes: false,
        },
      ],
    ])
    expect(useSceneGenerationSettingsStore.getState().settings.gameRules).toBe('Une règle maison.')
  })

  it('échec de l’enregistrement : NON ENREGISTRÉ, saisie gardée', async () => {
    vi.mocked(putUserSettingsNamespace).mockRejectedValue(apiRefusal('Serveur indisponible'))
    renderPage()
    const rules = await screen.findByLabelText('Règles du jeu')
    fireEvent.change(rules, { target: { value: 'Règle gardée' } })
    fireEvent.blur(rules)
    await waitFor(() => expect(saveState()).toHaveTextContent('NON ENREGISTRÉ · Serveur indisponible'))
    expect(rules).toHaveValue('Règle gardée')
    expect(localStorage.getItem('dialogueGenerator.sceneGeneration.v1')).toContain('Règle gardée')
  })

  it('plafond 3 : enregistré, le choix « Plafonné » part tout de suite', async () => {
    renderPage()
    fireEvent.click(await screen.findByLabelText('Plafonné à'))
    await waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalledTimes(1))
    expect(scenePut()[0][1]).toMatchObject({ choices: { mode: 'capped', max: 3 } })
    fireEvent.change(screen.getByLabelText('Plafond de réponses'), { target: { value: '5' } })
    await waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalledTimes(2), { timeout: 2000 })
    expect(scenePut()[1][1]).toMatchObject({ choices: { mode: 'capped', max: 5 } })
  })

  it.each([
    ['Plafond de réponses', '9', 'Entre 0 et 8 réponses.'],
    ['Longueur maximale (tokens)', '50', 'Entre 100 et'],
  ])('%s = %s : dit en place, rien n’est envoyé', async (label, value, message) => {
    renderPage()
    if (label === 'Plafond de réponses') fireEvent.click(await screen.findByLabelText('Plafonné à'))
    await waitFor(() => expect(saveState()).not.toHaveTextContent('ENREGISTREMENT'))
    vi.mocked(putUserSettingsNamespace).mockClear()
    const input = await screen.findByLabelText(label)
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
    expect(input).toHaveAccessibleDescription(new RegExp(message))
    expect(saveState()).toHaveTextContent(/^NON ENREGISTRÉ · /)
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('notes d’intention : coupées par défaut, cochées = enregistrées aussitôt au compte', async () => {
    renderPage()
    const box = await screen.findByRole('checkbox', { name: "Notes d'intention" })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    await waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalled())
    expect(scenePut().at(-1)?.[1]).toMatchObject({ intent_notes: true })
    expect(useSceneGenerationSettingsStore.getState().settings.intentNotes).toBe(true)
    await waitFor(() => expect(saveState()).toHaveTextContent(/^ENREGISTRÉ · \d{2}:\d{2}$/))
  })

  it('longueur 2000, prompt système vidé : enregistrés, « Rétablir » rend les règles par défaut', async () => {
    useSceneGenerationSettingsStore.setState({
      settings: { ...defaultSceneGenerationSettings(), gameRules: 'Autre', systemPrompt: 'Mon prompt' },
    })
    renderPage()
    fireEvent.change(await screen.findByLabelText('Longueur maximale (tokens)'), { target: { value: '2000' } })
    const prompt = screen.getByLabelText('Prompt système')
    expect(prompt).toHaveValue('Mon prompt')
    fireEvent.change(prompt, { target: { value: '' } })
    fireEvent.blur(prompt)
    await waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalled())
    expect(scenePut().at(-1)?.[1]).toMatchObject({ max_completion_tokens: 2000, system_prompt: null })

    const block = screen.getByTestId('settings-block-scene-generation')
    fireEvent.click(within(block).getAllByRole('button', { name: 'Rétablir' })[0])
    expect(screen.getByLabelText('Règles du jeu')).toHaveValue(defaultGameRules)
    await waitFor(() => expect(scenePut().at(-1)?.[1]).toMatchObject({ game_rules: defaultGameRules }))
    expect(await screen.findByTestId('scene-server-system-prompt')).toHaveTextContent('PROMPT DU SERVEUR')
  })

  it('nombre invalide : les règles tapées à côté s’enregistrent quand même', async () => {
    renderPage()
    fireEvent.change(await screen.findByLabelText('Longueur maximale (tokens)'), { target: { value: '50' } })
    const rules = screen.getByLabelText('Règles du jeu')
    fireEvent.change(rules, { target: { value: 'Règle gardée malgré tout' } })
    fireEvent.blur(rules)

    await waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalledTimes(1))
    expect(scenePut()[0][1]).toMatchObject({ game_rules: 'Règle gardée malgré tout', max_completion_tokens: null })
    await waitFor(() => expect(saveState()).toHaveTextContent(/^NON ENREGISTRÉ · Entre 100 et/))
  })

  it('plafond invalide puis revenu à la valeur enregistrée : ENREGISTRÉ, rien envoyé', async () => {
    renderPage()
    fireEvent.click(await screen.findByLabelText('Plafonné à'))
    await waitFor(() => expect(saveState()).toHaveTextContent(/^ENREGISTRÉ · /))
    vi.mocked(putUserSettingsNamespace).mockClear()
    const cap = screen.getByLabelText('Plafond de réponses')
    fireEvent.change(cap, { target: { value: '9' } })
    expect(saveState()).toHaveTextContent(/^NON ENREGISTRÉ · /)
    fireEvent.change(cap, { target: { value: '3' } })
    fireEvent.blur(cap)

    expect(saveState()).toHaveTextContent(/^ENREGISTRÉ$/)
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('préférence du compte arrivée après l’ouverture : le formulaire la suit', async () => {
    renderPage()
    const rules = await screen.findByLabelText('Règles du jeu')
    act(() => {
      useSceneGenerationSettingsStore.getState().setLocal({
        ...defaultSceneGenerationSettings(),
        gameRules: 'Règle du compte',
      })
    })
    expect(rules).toHaveValue('Règle du compte')
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })
})

describe('SettingsPage — Sauvegardes (story 10.3)', () => {
  it('phrase du board à la place de celle des réglages', async () => {
    vi.mocked(getSceneBackups).mockResolvedValue({
      archives: [],
      late: true,
      late_days: null,
      failure: null,
      running: false,
      remote: { status: 'off', at: null, reason: null },
    })
    renderPage('/reglages?section=sauvegardes')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sauvegardes' })).toBeInTheDocument()
    expect(screen.getByText('Toutes les scènes, chaque nuit, sans rien faire.')).toBeInTheDocument()
    expect(screen.queryByText(/Chaque réglage s'applique/)).toBeNull()
    expect(await screen.findByTestId('settings-backups')).toBeInTheDocument()
  })

})

