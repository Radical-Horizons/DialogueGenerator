import { act, render, screen, waitFor } from '@testing-library/react'
import { networkFailure } from '../../testFixtures/apiErrors'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vocabularyAPI from '../../api/vocabulary'
import { useNarrativeGuidesStore } from '../../store/narrativeGuidesStore'
import { useSyncStore } from '../../store/syncStore'
import { useVocabularyStore } from '../../store/vocabularyStore'
import { signInAs, signOut } from '../../testFixtures/accounts'
import { VocabularyGuidesTab } from './VocabularyGuidesTab'

vi.mock('../../api/vocabulary', () => ({
  getVocabularyStats: vi.fn(),
  syncVocabulary: vi.fn(),
  syncNarrativeGuides: vi.fn(),
  getNarrativeGuidesStatus: vi.fn(),
}))

const LAST_SYNC = '2026-12-25T10:00:00'

describe('VocabularyGuidesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useVocabularyStore.setState(useVocabularyStore.getInitialState(), true)
    useSyncStore.setState({ isSyncing: false, error: null })
    vi.mocked(vocabularyAPI.getVocabularyStats).mockResolvedValue({
      total: 7,
      by_popularité: { Mondialement: 4, Occulte: 3 },
      last_sync: null,
      guides_last_sync: null,
      token_configured: true,
    })
    useNarrativeGuidesStore.setState(useNarrativeGuidesStore.getInitialState(), true)
    vi.mocked(vocabularyAPI.getNarrativeGuidesStatus).mockResolvedValue([])
    signInAs('admin')
  })
  afterEach(signOut)

  it('un auteur lit les comptes sans lancer la synchronisation', async () => {
    signInAs('writer')
    render(<VocabularyGuidesTab />)

    expect(await screen.findByText('Total : 7 termes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Synchroniser depuis Notion' })).not.toBeInTheDocument()
    expect(screen.getByText("Seul l'administrateur lance cette synchronisation.")).toBeInTheDocument()
  })

  it('montre les comptes lus au montage', async () => {
    render(<VocabularyGuidesTab />)

    expect(await screen.findByText('Total : 7 termes')).toBeInTheDocument()
    expect(screen.getByText('Mondialement : 4 termes')).toBeInTheDocument()
    expect(screen.queryByText('4 termes du niveau Mondialement, tous envoyés')).not.toBeInTheDocument()
    act(() => useVocabularyStore.getState().setLevelMode('Mondialement', 'all'))
    expect(screen.getByText('4 termes du niveau Mondialement, tous envoyés')).toBeInTheDocument()
    expect(vocabularyAPI.getVocabularyStats).toHaveBeenCalledTimes(1)
  })

  it('relit les comptes et date la synchronisation', async () => {
    const synced = { success: true, last_sync: LAST_SYNC, error: null }
    vi.mocked(vocabularyAPI.syncVocabulary).mockResolvedValue({ ...synced, terms_count: 9 })
    vi.mocked(vocabularyAPI.syncNarrativeGuides).mockResolvedValue({
      ...synced,
      dialogue_guide_length: 1,
      narrative_guide_length: 1,
    })
    render(<VocabularyGuidesTab />)
    await screen.findByText('Total : 7 termes')

    vi.mocked(vocabularyAPI.getVocabularyStats).mockResolvedValue({
      total: 9,
      by_popularité: { Mondialement: 6, Occulte: 3 },
      last_sync: LAST_SYNC,
      guides_last_sync: LAST_SYNC,
      token_configured: true,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Synchroniser depuis Notion' }))

    expect(await screen.findByText('Total : 9 termes')).toBeInTheDocument()
    expect(screen.getByText(/synchronisation du vocabulaire : le 25\/12\/2026/)).toBeInTheDocument()
    expect(vocabularyAPI.getNarrativeGuidesStatus).toHaveBeenCalledTimes(2)
  })

  it('guides en échec : raison dite, seule la date du vocabulaire avance', async () => {
    vi.mocked(vocabularyAPI.syncVocabulary).mockResolvedValue({
      success: true, last_sync: LAST_SYNC, error: null, terms_count: 7,
    })
    vi.mocked(vocabularyAPI.syncNarrativeGuides).mockResolvedValue({
      success: false,
      last_sync: null,
      error: 'Page Notion illisible ou vide : Guide de narration.',
      dialogue_guide_length: 1,
      narrative_guide_length: 0,
    })
    render(<VocabularyGuidesTab />)
    await screen.findByText('Total : 7 termes')

    vi.mocked(vocabularyAPI.getVocabularyStats).mockResolvedValue({
      total: 7,
      by_popularité: {},
      last_sync: LAST_SYNC,
      guides_last_sync: '2026-11-02T10:00:00',
      token_configured: true,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Synchroniser depuis Notion' }))

    expect(await screen.findByText(/synchronisation des guides : le 02\/11\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/synchronisation du vocabulaire : le 25\/12\/2026/)).toBeInTheDocument()
    expect(screen.getByText('Page Notion illisible ou vide : Guide de narration.')).toBeInTheDocument()
  })

  it('sans token sur le serveur : date lue, bouton inactif avec sa raison', async () => {
    vi.mocked(vocabularyAPI.getVocabularyStats).mockResolvedValue({
      total: 7,
      by_popularité: {},
      last_sync: LAST_SYNC,
      guides_last_sync: LAST_SYNC,
      token_configured: false,
    })
    render(<VocabularyGuidesTab />)

    expect(await screen.findByText(/synchronisation du vocabulaire : le 25\/12\/2026/)).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Synchroniser depuis Notion' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription('Token Notion absent.')
    await userEvent.click(button)
    expect(vocabularyAPI.syncVocabulary).not.toHaveBeenCalled()
  })

  it('nomme les parties envoyées, et un titre que Notion n’a plus', async () => {
    vi.mocked(vocabularyAPI.getNarrativeGuidesStatus).mockResolvedValue([
      { label: 'Guide des dialogues', synchronized: true, sent: ['Niveau de langue'], missing: ['Structure type'] },
      { label: 'Guide de narration', synchronized: false, sent: [], missing: [] },
    ])
    render(<VocabularyGuidesTab />)

    expect(await screen.findByText(/Guide des dialogues : Niveau de langue/)).toBeInTheDocument()
    expect(screen.getByText('Titre introuvable dans Notion, non envoyé : Structure type')).toBeInTheDocument()
    expect(screen.getByText("Guide de narration : jamais synchronisé, rien n'est envoyé")).toBeInTheDocument()
  })

  it("dit que l'état des guides n'a pas pu être lu", async () => {
    vi.mocked(vocabularyAPI.getNarrativeGuidesStatus).mockRejectedValue(networkFailure())
    render(<VocabularyGuidesTab />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/serveur injoignable/i)
  })

  it("dit l'échec de la lecture, sans bloc de statistiques", async () => {
    vi.mocked(vocabularyAPI.getVocabularyStats).mockRejectedValue(networkFailure())
    render(<VocabularyGuidesTab />)

    expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(/^Total :/)).not.toBeInTheDocument())
  })
})
