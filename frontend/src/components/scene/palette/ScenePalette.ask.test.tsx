/**
 * Groupe DEMANDER de la palette (story 20.22, board `Discussion`, état `palette`) : en tête dès
 * qu'une question est tapée, pied « ↵ DEMANDER » et coût annoncé, ↵ ouvre le tiroir prérempli
 * (aucun appel au modèle), jamais avec `>`, pour un invité, au téléphone ni sans écran connu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as aiConversationsAPI from '../../../api/aiConversations'
import type { UiHelpScreen } from '../../../api/aiConversations'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import * as gddFichesAPI from '../../../api/gddFiches'
import { useAskStore } from '../../../store/askStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { ScenePalette } from './ScenePalette'
import { buildPaletteModel } from './scenePaletteModel'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../../api/gddFiches', () => ({ searchGddFiches: vi.fn() }))
vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  previewAIConversation: vi.fn(),
  createAIConversation: vi.fn(),
  postAIConversationMessage: vi.fn(),
  estimateAIConversationTurn: vi.fn(),
}))

const QUESTION = 'Que sait-on des Moribandons ?'
const COMMANDS = [{ id: 'nav.fiches', label: 'Fiches du GDD', run: vi.fn() }]

function renderPalette(askScreen: UiHelpScreen | null = 'scene.script') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ScenePalette openSceneId={null} askScreen={askScreen} commands={COMMANDS} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  act(() => useCommandPaletteStore.getState().open())
}

const input = () => screen.getByTestId('scene-palette-input')
const type = (value: string) => fireEvent.change(input(), { target: { value } })
const groupLabels = () => screen.queryAllByRole('group').map((g) => g.getAttribute('aria-label'))

describe('Palette — DEMANDER (story 20.22)', () => {
  beforeEach(() => {
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: [], total: 0, sample: SAMPLE_LISTING })
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue({ query: '', total: 0, results: [] })
    vi.mocked(aiConversationsAPI.previewAIConversation).mockReturnValue(new Promise(() => {}))
    useGraphStore.getState().resetGraph()
    useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
    useDrawerStore.getState().setAllowed('ask', true)
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'u', username: 'marc', role: 'writer' } } as never)
  })

  afterEach(() => {
    vi.clearAllMocks()
    act(() => useCommandPaletteStore.getState().close())
    useDrawerStore.getState().closeDrawer()
  })

  it('board : DEMANDER en tête, deux rangées, la première sélectionnée, pied « ↵ DEMANDER »', () => {
    renderPalette()
    expect(screen.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-label', 'Chercher, aller à ou demander')
    type(QUESTION)

    expect(groupLabels()[0]).toBe('DEMANDER')
    const ask = within(screen.getByRole('group', { name: 'DEMANDER' }))
    expect(ask.getByText('LA QUESTION PART TELLE QUE TAPÉE')).toBeInTheDocument()
    const rows = ask.getAllByRole('option')
    expect(groupLabels()).toEqual(['DEMANDER', 'COMMANDES'])
    expect(rows.map((r) => r.textContent?.replace('↵', ''))).toEqual([
      'Demander au GDDLe modèle répond à partir des fiches trouvées, et les cite.FICHES',
      'Demander comment faire dans l’outilLe modèle répond à partir des guides et de l’écran ouvert.GUIDES',
    ])
    expect(rows[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/NAVIGUER/)).toHaveTextContent('↑↓ NAVIGUER · ↵ DEMANDER · ÉCHAP FERMER')
    expect(screen.getByTestId('scene-palette-ask-cost')).toHaveTextContent('COÛT AFFICHÉ DANS LE TIROIR AVANT L’ENVOI')
    expect(screen.queryByTestId('scene-palette-total')).toBeNull()
  })

  it('↵ : tiroir ouvert sur la question telle que tapée, sans appel au modèle', () => {
    renderPalette()
    type(`  ${QUESTION}`)
    fireEvent.keyDown(input(), { key: 'Enter' })

    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
    expect(useDrawerStore.getState().open).toEqual({ kind: 'ask' })
    expect(useAskStore.getState()).toMatchObject({ mode: 'gdd', draft: QUESTION, screen: 'scene.script' })
    expect(aiConversationsAPI.createAIConversation).not.toHaveBeenCalled()
    expect(aiConversationsAPI.postAIConversationMessage).not.toHaveBeenCalled()
  })

  it('« Demander comment faire » : question sur l’outil, avec l’écran de l’hôte', () => {
    renderPalette('fiches')
    type('Comment synchroniser une fiche ?')
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    expect(screen.getByText(/NAVIGUER/)).toHaveTextContent('↵ DEMANDER')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(useAskStore.getState()).toMatchObject({ mode: 'ui', screen: 'fiches' })
    expect(useDrawerStore.getState().open).toEqual({ kind: 'ask' })
  })

  it('rangée ordinaire sélectionnée : pied « ↵ OUVRIR » et compte des résultats', () => {
    renderPalette()
    type(QUESTION)
    const command = within(screen.getByRole('group', { name: 'COMMANDES' })).getAllByRole('option')[0]!
    fireEvent.mouseMove(command)
    expect(command).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/NAVIGUER/)).toHaveTextContent('↑↓ NAVIGUER · ↵ OUVRIR · ÉCHAP FERMER')
    expect(screen.getByTestId('scene-palette-total')).toHaveTextContent('0 RÉSULTATS · 2 COMMANDES')
    expect(screen.queryByTestId('scene-palette-ask-cost')).toBeNull()
  })

  it('jamais avec `>`, ni sous deux caractères, ni sans tiroir possible (téléphone), ni sans écran', () => {
    renderPalette()
    type('>vue')
    expect(groupLabels()).not.toContain('DEMANDER')
    type('a')
    expect(groupLabels()).not.toContain('DEMANDER')
    act(() => useDrawerStore.getState().setAllowed('ask', false))
    type(QUESTION)
    expect(groupLabels()).not.toContain('DEMANDER')
  })

  it('invité : pas de DEMANDER, ↵ ouvre le premier résultat', () => {
    useAuthStore.setState({ isAuthenticated: false, user: null } as never)
    renderPalette()
    type('Fiches')
    expect(groupLabels()).not.toContain('DEMANDER')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(COMMANDS[0]!.run).toHaveBeenCalledTimes(1)
    expect(useDrawerStore.getState().open).toBeNull()
  })

  it('modèle pur : DEMANDER hors des comptes de résultats', () => {
    const model = buildPaletteModel({
      query: QUESTION,
      scenes: [],
      openSceneId: null,
      lines: [],
      fiches: null,
      commands: [],
      ask: true,
    })
    expect(model.groups[0]?.label).toBe('DEMANDER')
    expect(model.rows.map((r) => r.target)).toEqual([
      { type: 'ask', mode: 'gdd', text: QUESTION },
      { type: 'ask', mode: 'ui', text: QUESTION },
    ])
    expect(model.contentCount).toBe(0)
    expect(buildPaletteModel({ query: QUESTION, scenes: [], openSceneId: null, lines: [], fiches: null, commands: [] }).groups).toEqual([])
  })

  it('sans écran connu (hôte sans DEMANDER) : rien', () => {
    renderPalette(null)
    type(QUESTION)
    expect(groupLabels()).not.toContain('DEMANDER')
  })
})
