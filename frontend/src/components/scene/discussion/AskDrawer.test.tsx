/**
 * Tiroir « Demander » (story 20.22, board `Discussion`, état `gdd`) : en-tête, extraits envoyés,
 * coût estimé, CTRL+↵, réponse et puces SOURCES vers les fiches et les guides, verrou invité.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../api/aiConversations'
import type { AIConversation, AIConversationGeneration, AIConversationSource } from '../../../api/aiConversations'
import { useAskStore } from '../../../store/askStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { AskDrawer } from './AskDrawer'

vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  previewAIConversation: vi.fn(),
  createAIConversation: vi.fn(),
  postAIConversationMessage: vi.fn(),
  estimateAIConversationTurn: vi.fn(),
}))

const fiche = (key: string, name: string, entry: string): AIConversationSource => ({
  key,
  kind: 'fiche',
  name,
  category: 'personnages',
  category_label: 'Personnages',
  entry_id: entry,
  guide_id: null,
  section_id: null,
})
const guide: AIConversationSource = {
  key: '1',
  kind: 'guide',
  name: 'Lancer un lot',
  category: null,
  category_label: 'Lot et revue',
  entry_id: null,
  guide_id: 'lot-et-revue',
  section_id: 'lancer-un-lot',
}

const gen = (sources: AIConversationSource[], extra: Partial<AIConversationGeneration> = {}): AIConversationGeneration => ({
  output_text: null,
  output_line: null,
  reasoning_summary: null,
  model_name: 'gpt-6-luna',
  generated_at: null,
  request_id: null,
  call_id: null,
  option_rank: null,
  option_count: null,
  sources,
  ...extra,
})

const estimate = { model_name: 'gpt-6-luna', prompt_tokens: 5600, completion_tokens: 400, estimated_cost_usd: 0.01, estimated_cost_eur: 0.0092 }
const FICHES = [fiche('1', 'Forgeronne', 'f1'), fiche('2', 'Grish T’vok', 'f2')]

function setup(state: Partial<ReturnType<typeof useAskStore.getState>>) {
  useDrawerStore.getState().setAllowed('ask', true)
  useDrawerStore.getState().openDrawer({ kind: 'ask' })
  useAskStore.setState({
    mode: 'gdd',
    screen: 'accueil',
    lock: null,
    preview: null,
    previewState: 'idle',
    conversation: null,
    draft: '',
    pendingQuestion: null,
    sending: false,
    turnError: null,
    full: false,
    budgetQuota: null,
    budgetBlocked: false,
    estimate: null,
    ...state,
  })
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <AskDrawer onClose={onClose} />
    </MemoryRouter>,
  )
  return { onClose }
}

const answered = (): AIConversation => ({
  id: 'conv',
  subject: { kind: 'gdd_query', question: 'Qui forge à Port-Sel ?' },
  title: 'Qui forge à Port-Sel ?',
  model_name: 'gpt-6-luna',
  generation: gen(FICHES),
  messages: [
    {
      id: 'm0',
      position: 0,
      role: 'user',
      content: 'Qui forge à Port-Sel ?',
      reasoning_summary: null,
      llm_call_id: null,
      model_name: null,
      cost_usd: null,
      created_at: '2026-12-17T11:31:00Z',
      sources: [],
    },
    {
      id: 'm1',
      position: 1,
      role: 'assistant',
      content: 'La Forgeronne [1].',
      reasoning_summary: null,
      llm_call_id: 'c1',
      model_name: 'gpt-6-luna',
      cost_usd: 0.002,
      created_at: '2026-12-17T11:31:05Z',
      sources: [FICHES[0]!],
    },
  ],
  created_at: '2026-12-17T11:31:00Z',
  updated_at: '2026-12-17T11:31:05Z',
  max_messages: 40,
})

describe('AskDrawer (story 20.22)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.previewAIConversation).mockResolvedValue({ generation: gen(FICHES), estimate, max_messages: 40 })
    vi.mocked(api.estimateAIConversationTurn).mockResolvedValue(estimate)
  })

  it('premier tour : question préremplie, sujet · fiches trouvées · modèle, extraits et coût', () => {
    setup({ draft: 'Qui forge à Port-Sel ?', preview: { generation: gen(FICHES), maxMessages: 40 }, previewState: 'ready', estimate })
    const drawer = screen.getByTestId('scene-ask-drawer')
    expect(drawer).toHaveTextContent('QUESTION AU GDD')
    expect(screen.getByRole('heading', { name: 'Qui forge à Port-Sel ?' })).toBeInTheDocument()
    expect(screen.getByTestId('ask-subline')).toHaveTextContent('SUJET GDD · 2 FICHES TROUVÉES · GPT-6-LUNA')
    const extracts = screen.getByTestId('ask-extracts')
    expect(extracts).toHaveTextContent('EXTRAITS ENVOYÉS AU MODÈLE · 2 FICHES')
    expect(within(extracts).getByRole('link', { name: 'Forgeronne' })).toHaveAttribute('href', '/fiches?cat=personnages&fiche=f1')
    expect(screen.getByTestId('ask-field')).toHaveValue('Qui forge à Port-Sel ?')
    expect(screen.getByTestId('ask-cost')).toHaveTextContent('≈ 6 000 TOKENS · ≈ 0,009 €')
    expect(screen.getByTestId('ask-count')).toHaveTextContent('0 / 40 MESSAGES')
    expect(screen.getByTestId('ask-empty')).toBeInTheDocument()
    expect(api.createAIConversation).not.toHaveBeenCalled()
  })

  it('CTRL+↵ envoie (conversation créée à ce moment-là)', () => {
    const send = vi.spyOn(useAskStore.getState(), 'send').mockResolvedValue()
    setup({ draft: 'Qui forge ?', preview: { generation: gen(FICHES), maxMessages: 40 }, previewState: 'ready', estimate })
    fireEvent.keyDown(screen.getByTestId('ask-field'), { key: 'Enter', ctrlKey: true })
    expect(send).toHaveBeenCalledTimes(1)
    send.mockRestore()
  })

  it('aperçu pas prêt : Envoyer désactivé', () => {
    setup({ draft: 'Qui forge ?', previewState: 'loading' })
    expect(screen.getByTestId('ask-send')).toHaveAttribute('aria-disabled', 'true')
  })

  it('réponse : texte, coût réel en $, puce SOURCES vers l’écran Fiches', () => {
    setup({ conversation: answered(), estimate })
    const answer = screen.getByTestId('ask-answer')
    expect(answer).toHaveTextContent('La Forgeronne [1].')
    expect(answer).toHaveTextContent('0,002 $')
    const chips = within(answer).getByTestId('ask-sources')
    expect(within(chips).getByRole('link', { name: /Forgeronne/ })).toHaveAttribute('href', '/fiches?cat=personnages&fiche=f1')
    expect(screen.getByTestId('ask-new')).toBeInTheDocument()
    expect(screen.getByTestId('ask-count')).toHaveTextContent('2 / 40 MESSAGES')
  })

  it('aide sur l’outil : écran ouvert listé, source vers la section du guide', () => {
    setup({
      mode: 'ui',
      screen: 'scene.script',
      draft: 'Comment lancer un lot ?',
      preview: { generation: gen([guide], { screen: 'scene.script', screen_label: 'Scène — vue Script' }), maxMessages: 40 },
      previewState: 'ready',
      estimate,
    })
    expect(screen.getByTestId('scene-ask-drawer')).toHaveTextContent('QUESTION SUR L’OUTIL')
    expect(screen.getByTestId('ask-screen')).toHaveTextContent('SCÈNE — VUE SCRIPT')
    expect(screen.getByRole('link', { name: 'Lancer un lot' })).toHaveAttribute('href', '/aide?guide=lot-et-revue#lancer-un-lot')
  })

  it('aucune fiche trouvée : le tiroir le dit', () => {
    setup({ draft: 'Bonjour ?', preview: { generation: gen([]), maxMessages: 40 }, previewState: 'ready', estimate })
    expect(screen.getByTestId('ask-subline')).toHaveTextContent('0 FICHE TROUVÉE')
    expect(screen.getByTestId('ask-extracts')).toHaveTextContent('Aucune fiche ne correspond')
  })

  it('invité : verrou, lien de connexion, aucun champ', () => {
    setup({ lock: 'guest', draft: 'Qui ?' })
    expect(screen.getByTestId('ask-lock')).toHaveTextContent('LECTURE SEULE · MODE INVITÉ')
    expect(screen.getByRole('link', { name: 'Se connecter pour demander' })).toHaveAttribute('href', '/login')
    expect(screen.queryByTestId('ask-field')).toBeNull()
    expect(screen.queryByTestId('ask-extracts')).toBeNull()
  })

  it('échec de l’aperçu : message, pas d’extraits', () => {
    setup({ draft: 'Qui ?', previewState: 'error' })
    expect(screen.getByTestId('ask-preview-error')).toBeInTheDocument()
    expect(screen.queryByTestId('ask-extracts')).toBeNull()
  })

  it('ÉCHAP ferme', () => {
    const { onClose } = setup({ draft: 'Qui ?', preview: { generation: gen(FICHES), maxMessages: 40 }, previewState: 'ready', estimate })
    fireEvent.keyDown(screen.getByTestId('ask-field'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
