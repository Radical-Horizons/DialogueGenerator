/**
 * Emplacement à écrire (story 20.11 lot B) : repos (consigne, estimation, Générer, taper), invité,
 * budget, EN ÉCRITURE (trace repliée, reçus, ÉCHAP), interrompu, échec. Store réel, actions
 * espionnées : aucun appel réseau ni LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ESTIMATE_OVER_BUDGET_MESSAGE, WriteSlot } from './WriteSlot'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { LOT_READING_MESSAGE, writeSlotKey, type WriteSlotGeneration, type WriteSlotTarget } from '../../../store/writeSlot/model'
import { EMPTY_GENERATION_DRAFT } from '../../../api/graphGenerationJobs'
import { estimateCost } from '../../../api/graph'
import { getBudget } from '../../../api/costs'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'

vi.mock('../../../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19, own_quota: false, team_quota: 20 }),
}))

vi.mock('../../../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/graph')>()),
  estimateCost: vi.fn().mockResolvedValue({
    prompt_tokens: 12000,
    completion_tokens: 500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.05,
    provider: 'openai',
    model_id: 'gpt-6.2-sol',
  }),
  estimateOpeningCost: vi.fn().mockResolvedValue({
    prompt_tokens: 12000,
    completion_tokens: 500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.05,
    provider: 'openai',
    model_id: 'gpt-6.2-sol',
  }),
}))

const SCENE = 'forge'
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }
const KEY = writeSlotKey(SCENE, TARGET)

function renderSlot(props: Partial<Parameters<typeof WriteSlot>[0]> = {}) {
  const onWrite = vi.fn()
  const onClose = vi.fn()
  const view = render(
    <MemoryRouter>
      <WriteSlot
        variant="script"
        target={TARGET}
        label="Suite à écrire"
        linkText="SUITE DE LA RÉPONSE 01 — À ÉCRIRE"
        sideLabel="SUITE DE LA RÉPONSE 01"
        speakerColor="#fff"
        readOnly={false}
        onWrite={onWrite}
        onClose={onClose}
        {...props}
      />
    </MemoryRouter>,
  )
  return { ...view, onWrite, onClose }
}

function setGeneration(patch: Partial<WriteSlotGeneration>) {
  const generation: WriteSlotGeneration = {
    runId: 1,
    kind: 'continuation',
    opening: false,
    choiceKey: null,
    nodeId: null,
    replaceIndex: null,
    status: 'streaming',
    dialogueId: SCENE,
    target: TARGET,
    instructions: 'x',
    jobId: 'job-1',
    draft: EMPTY_GENERATION_DRAFT,
    trace: '',
    costEngagedUsd: 0.01,
    receivedTokens: 1180,
    expectedTokens: 4000,
    startedAt: Date.now() - 60_000,
    error: null,
    result: null,
    keepOnStop: false,
    streamUrl: '/jobs/job-1/stream',
    resumed: false,
    ...patch,
  }
  act(() => useWriteSlotStore.setState({ generations: { [KEY]: generation } }))
}

const ACTIONS = (({ generate, generateOpening, interrupt, keepWritten, discard, retry }) => ({
  generate,
  generateOpening,
  interrupt,
  keepWritten,
  discard,
  retry,
}))(
  useWriteSlotStore.getState(),
)

/** Action du store remplacée pour le test (un espion posé sur `getState()` survivrait au `set` suivant). */
function stubAction<K extends keyof typeof ACTIONS>(name: K, fn: ReturnType<typeof vi.fn>) {
  useWriteSlotStore.setState({ [name]: fn } as never)
  return fn
}

const consigne = () => screen.getByTestId('write-slot-instructions')
const generateButton = () => screen.getByTestId('write-slot-generate')

/** Début, fin et échec s'annoncent par `announcerStore` : une zone ici les lirait deux fois. */
const expectSilent = () => expect(document.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull()

describe('WriteSlot (story 20.11 lot B)', () => {
  beforeEach(() => {
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: SCENE,
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c0', text: 'Réparez.' }] },
        },
      ],
    })
  })

  afterEach(() => {
    useAuthStore.setState({ user: null } as never)
    useWriteSlotStore.setState(ACTIONS)
    vi.restoreAllMocks()
    vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19, own_quota: false, team_quota: 20 })
    useWriteSlotStore.getState().reset()
  })

  it('repos : taper, consigne, « Générer la suite CTRL+↵ » et l’estimation (consigne comprise)', async () => {
    const { onWrite } = renderSlot()
    expect(screen.getByText('Écrire la réplique de Grish…')).toBeInTheDocument()
    expect(consigne()).toHaveAttribute('placeholder', 'Décrire ce qui doit se passer (facultatif)')
    expect(generateButton()).toHaveTextContent('Générer la suite')
    expect(generateButton()).toHaveTextContent('CTRL+↵')
    expect(screen.getByText('ou taper directement')).toBeInTheDocument()
    fireEvent.change(consigne(), { target: { value: 'Il refuse.' } })
    await waitFor(() => expect(screen.getByTestId('write-slot-estimate')).toHaveTextContent(/TOKENS · ≈ .*€ · .* · 1 OPTION/))
    const lastRequest = vi.mocked(estimateCost).mock.calls.at(-1)?.[0]
    expect(lastRequest?.user_instructions).toContain('Il refuse.')
    expect(lastRequest?.target_choice_index).toBe(0)
    fireEvent.click(screen.getByTestId('write-slot-type'))
    expect(onWrite).toHaveBeenCalledTimes(1)
  })

  it('consigne gardée par emplacement en mémoire de session, jamais dans le document', () => {
    const first = renderSlot()
    fireEvent.change(consigne(), { target: { value: 'Il refuse.' } })
    first.unmount()
    renderSlot()
    expect(consigne()).toHaveValue('Il refuse.')
    expect(JSON.stringify(useGraphStore.getState().document ?? {})).not.toContain('Il refuse.')
    expect(JSON.stringify(useGraphStore.getState().nodes)).not.toContain('Il refuse.')
  })

  it('CTRL+↵ dans la consigne ou sur l’emplacement : une génération ; ↵ sur l’emplacement : taper', () => {
    const generate = stubAction('generate', vi.fn().mockResolvedValue(true))
    const { onWrite } = renderSlot()
    fireEvent.keyDown(consigne(), { key: 'Enter', ctrlKey: true })
    expect(generate).toHaveBeenCalledWith(TARGET, expect.anything())
    fireEvent.keyDown(screen.getByTestId('script-slot'), { key: 'Enter' })
    expect(onWrite).toHaveBeenCalledTimes(1)
  })

  it('consigne sur plusieurs lignes : ↵ va à la ligne, sans générer ; la copie invisible porte le texte', () => {
    const generate = stubAction('generate', vi.fn().mockResolvedValue(true))
    const { onWrite } = renderSlot()
    expect(consigne().tagName).toBe('TEXTAREA')
    expect(consigne()).toHaveAttribute('spellcheck', 'false')
    expect(fireEvent.keyDown(consigne(), { key: 'Enter' })).toBe(true)
    expect(generate).not.toHaveBeenCalled()
    expect(onWrite).not.toHaveBeenCalled()
    fireEvent.change(consigne(), { target: { value: 'Il refuse.\nPuis il part.' } })
    expect(consigne().previousElementSibling?.textContent).toBe('Il refuse.\nPuis il part. ')
  })

  it('lancer démonte la consigne : l’emplacement garde le focus, ÉCHAP interrompt', () => {
    const interrupt = stubAction('interrupt', vi.fn())
    renderSlot()
    act(() => consigne().focus())
    setGeneration({})
    expect(screen.getByTestId('script-slot')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(interrupt).toHaveBeenCalled()
  })

  it('génération lancée ailleurs, ou focus parti entre-temps : l’emplacement ne prend rien', () => {
    renderSlot()
    setGeneration({})
    expect(document.body).toHaveFocus()
    act(() => useWriteSlotStore.setState({ generations: {} }))
    const other = document.body.appendChild(document.createElement('input'))
    act(() => consigne().focus())
    act(() => other.focus())
    setGeneration({})
    expect(other).toHaveFocus()
    other.remove()
  })

  it('invité : « Connexion requise », ni champ, ni bouton, ni estimation', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } } as never)
    renderSlot({ readOnly: true })
    expect(screen.getByText('Connexion requise pour écrire la suite.')).toBeInTheDocument()
    expect(screen.queryByTestId('write-slot-instructions')).toBeNull()
    expect(screen.queryByTestId('write-slot-generate')).toBeNull()
    expect(screen.queryByTestId('write-slot-estimate')).toBeNull()
    expect(screen.queryByTestId('write-slot-type')).toBeNull()
  })

  it('connecté sans droit d’écriture : « Lecture seule », pas « Connexion requise »', () => {
    useAuthStore.setState({ user: { id: '2', username: 'lecteur', role: 'user', is_active: true } } as never)
    renderSlot({ readOnly: true })
    expect(screen.getByText('Lecture seule : la scène ne peut pas être écrite ici.')).toBeInTheDocument()
    expect(screen.queryByText('Connexion requise pour écrire la suite.')).toBeNull()
    expect(screen.queryByTestId('write-slot-generate')).toBeNull()
  })

  it('budget atteint : Générer éteint avec la raison, taper reste possible', async () => {
    vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 20, percentage: 100, remaining: 0, own_quota: false, team_quota: 20 })
    const generate = stubAction('generate', vi.fn())
    renderSlot()
    await waitFor(() => expect(generateButton()).toBeDisabled())
    expect(screen.getByTestId('budget-reached')).toHaveTextContent('BUDGET MENSUEL ATTEINT')
    fireEvent.keyDown(consigne(), { key: 'Enter', ctrlKey: true })
    expect(generate).not.toHaveBeenCalled()
    expect(screen.getByTestId('write-slot-type')).toBeEnabled()
  })

  it('refus 429 sous le plafond : la raison du serveur s’affiche en place', () => {
    act(() => useWriteSlotStore.setState({ blocked: { [KEY]: 'Le coût estimé dépasse le budget.' } }))
    renderSlot()
    expect(screen.getByTestId('write-slot-blocked')).toHaveTextContent('Le coût estimé dépasse le budget.')
  })

  it('retenue pendant la lecture du lot : dit en place, la consigne reste ; ÉCHAP ou « Annuler » y renonce', () => {
    const { onClose } = renderSlot({ variant: 'card' })
    const hold = () => act(() => useWriteSlotStore.setState({ held: { [KEY]: true } }))
    fireEvent.change(consigne(), { target: { value: 'Il refuse.' } })
    hold()
    expect(screen.getByTestId('write-slot-blocked')).toHaveTextContent(LOT_READING_MESSAGE)
    expect(screen.getByTestId('card-write-slot')).toHaveAttribute('data-slot-status', 'held')
    fireEvent.keyDown(consigne(), { key: 'Escape' })
    expect(useWriteSlotStore.getState().held).toEqual({})
    expect(onClose).not.toHaveBeenCalled()
    expect(consigne()).toHaveValue('Il refuse.')
    hold()
    fireEvent.click(screen.getByTestId('write-slot-cancel-held'))
    expect(useWriteSlotStore.getState().held).toEqual({})
    expect(screen.queryByTestId('write-slot-blocked')).toBeNull()
  })

  it('EN ÉCRITURE : réplique reçue et curseur, reçus et coût engagé, pas de TRACE avant la trace', () => {
    setGeneration({ draft: { title: '', line: 'Ah — vous avez *Il sourit.* passé', choices: [] } })
    renderSlot()
    expectSilent()
    expect(screen.getByTestId('write-slot-draft')).toHaveTextContent('Ah — vous avez')
    expect(screen.getByTestId('write-slot-caret')).toBeInTheDocument()
    expect(screen.getByTestId('write-slot-received').textContent).toMatch(/1\s180 \/ ≈ 4\s000 TOKENS REÇUS · 0,0093\s€ ENGAGÉS/)
    expect(screen.queryByTestId('write-slot-trace-toggle')).toBeNull()
    expect(screen.getByTestId('write-slot-keep')).toHaveTextContent('Garder ce qui est écrit')
    expect(screen.getByTestId('write-slot-interrupt')).toHaveTextContent('InterrompreÉCHAP')
  })

  it('TRACE ▸ repliée, se déplie ; ÉCHAP interrompt', () => {
    const interrupt = stubAction('interrupt', vi.fn().mockResolvedValue(undefined))
    setGeneration({ trace: 'The player accepted.' })
    renderSlot()
    const toggle = screen.getByTestId('write-slot-trace-toggle')
    expect(toggle).toHaveTextContent('TRACE ▸')
    expect(screen.queryByTestId('write-slot-trace')).toBeNull()
    fireEvent.click(toggle)
    expect(screen.getByTestId('write-slot-trace')).toHaveTextContent('The player accepted.')
    fireEvent.keyDown(screen.getByTestId('write-slot-keep'), { key: 'Escape' })
    expect(interrupt).toHaveBeenCalledWith(KEY)
  })

  it('interrompu : texte et coût gardés, « Garder ce qui est écrit » et « Retirer »', () => {
    const keep = stubAction('keepWritten', vi.fn().mockResolvedValue('n'))
    const discard = stubAction('discard', vi.fn())
    setGeneration({ status: 'interrupted', draft: { title: '', line: 'Je pars', choices: [] } })
    renderSlot()
    expectSilent()
    expect(screen.queryByTestId('write-slot-caret')).toBeNull()
    expect(screen.getByTestId('write-slot-received')).toHaveTextContent('ENGAGÉS')
    fireEvent.click(screen.getByTestId('write-slot-keep'))
    expect(keep).toHaveBeenCalledWith(KEY)
    fireEvent.click(screen.getByTestId('write-slot-discard'))
    expect(discard).toHaveBeenCalledWith(KEY)
  })

  it('échec (délai) : « ÉCHEC · DÉLAI DÉPASSÉ APRÈS 60 S », Réessayer CTRL+↵', () => {
    const retry = stubAction('retry', vi.fn().mockResolvedValue(true))
    setGeneration({
      status: 'error',
      draft: { title: '', line: 'Je pa', choices: [] },
      error: { code: 'timeout', message: "Le modèle n'a pas répondu à temps.", elapsedMs: 60_000 },
    })
    renderSlot()
    const slot = screen.getByTestId('script-slot')
    expect(slot).toHaveTextContent('ÉCHEC · DÉLAI DÉPASSÉ APRÈS 60 S')
    expect(slot).toHaveTextContent('Le texte reçu est gardé.')
    expect(screen.getByTestId('write-slot-retry')).toHaveTextContent('RéessayerCTRL+↵')
    fireEvent.keyDown(screen.getByTestId('write-slot-retry'), { key: 'Enter', ctrlKey: true })
    expect(retry).toHaveBeenCalledWith(KEY)
  })

  it('Graphe : ÉCHAP au repos referme l’emplacement ; « Générer », sans « 1 OPTION »', async () => {
    const { onClose } = renderSlot({ variant: 'card', linkText: 'SUITE · RÉP. 01' })
    expect(screen.getByTestId('card-write-slot')).toHaveClass('nodrag', 'nowheel', 'nopan')
    expect(generateButton()).toHaveTextContent('GénérerCTRL+↵')
    await waitFor(() => expect(screen.getByTestId('write-slot-estimate')).toHaveTextContent('TOKENS'))
    expect(screen.getByTestId('write-slot-estimate')).not.toHaveTextContent('OPTION')
    fireEvent.keyDown(consigne(), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('la trace reste lisible après une interruption et après un échec', () => {
    setGeneration({ status: 'interrupted', trace: 'Il cache le sang sur la lame.' })
    const { unmount } = renderSlot()
    fireEvent.click(screen.getByTestId('write-slot-trace-toggle'))
    expect(screen.getByTestId('write-slot-trace')).toHaveTextContent('Il cache le sang sur la lame.')
    unmount()
    setGeneration({
      status: 'error',
      trace: 'Il hésite.',
      error: { code: 'api_error', message: 'Refus du fournisseur.', elapsedMs: 3000 },
    })
    renderSlot()
    expectSilent()
    expect(screen.getByTestId('write-slot-trace-toggle')).toHaveTextContent('TRACE ▸')
  })

  it('estimation : même contenu du parent que la requête facturée (issues vers des cartes absentes retirées)', async () => {
    useGraphStore.setState({
      layout: { nodes: {} },
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: {
            id: 'START',
            speaker: 'Grish',
            line: 'Bonjour.',
            choices: [{ choiceId: 'c0', text: 'Forcez.', test: 'Force+Athlétisme:8', testFailureNode: 'node-gone' }],
          },
        },
      ],
    })
    renderSlot()
    await waitFor(() => expect(estimateCost).toHaveBeenCalled())
    const request = vi.mocked(estimateCost).mock.calls.at(-1)?.[0]
    expect(JSON.stringify(request?.parent_node_content)).not.toContain('node-gone')
  })

  it('estimation : déplacer une carte ne relance pas l’estimation', async () => {
    vi.mocked(estimateCost).mockClear()
    renderSlot()
    await waitFor(() => expect(estimateCost).toHaveBeenCalledTimes(1))
    act(() =>
      useGraphStore.setState((state) => ({
        nodes: state.nodes.map((node) => ({ ...node, position: { x: node.position.x + 50, y: node.position.y + 20 } })),
      })),
    )
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(estimateCost).toHaveBeenCalledTimes(1)
  })
})

describe('WriteSlot — première réplique d’une scène vide (story 20.11 lot C, board Fiche)', () => {
  const OPENING: WriteSlotTarget = { parentNodeId: '', choiceIndex: null, outcome: null, speaker: 'Grish' }

  beforeEach(() => {
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ documentId: SCENE, nodes: [] })
  })

  afterEach(() => {
    useWriteSlotStore.setState(ACTIONS)
    vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19, own_quota: false, team_quota: 20 })
    useWriteSlotStore.getState().reset()
  })

  it('« Écrire la première réplique de X… », bouton de 36 px, estimation « 1 OPTION » ; CTRL+↵ = generateOpening', async () => {
    const generateOpening = stubAction('generateOpening', vi.fn().mockResolvedValue(true))
    const generate = stubAction('generate', vi.fn().mockResolvedValue(true))
    renderSlot({ opening: true, target: OPENING, label: 'Première réplique à écrire' })
    expect(screen.getByRole('button', { name: 'Écrire la première réplique de Grish…' })).toBeInTheDocument()
    expect(generateButton()).toHaveTextContent('Générer la première réplique')
    expect(generateButton().style.height).toBe('36px')
    expect(screen.getByText('ou taper directement')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('write-slot-estimate')).toHaveTextContent(/≈ 12.500 TOKENS · ≈ .*€ · .* · 1 OPTION/))
    fireEvent.keyDown(consigne(), { key: 'Enter', ctrlKey: true })
    expect(generateOpening).toHaveBeenCalledWith('Grish', expect.anything())
    expect(generate).not.toHaveBeenCalled()
  })

  it('coût annoncé au-delà du budget restant : l’alerte s’affiche et « Générer » s’éteint', async () => {
    vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 19.97, percentage: 99.8, remaining: 0.03, own_quota: false, team_quota: 20 })
    const generateOpening = stubAction('generateOpening', vi.fn())
    renderSlot({ opening: true, target: OPENING, label: 'Première réplique à écrire' })
    await waitFor(() => expect(generateButton()).toBeDisabled())
    expect(screen.getByTestId('write-slot-blocked')).toHaveTextContent(ESTIMATE_OVER_BUDGET_MESSAGE)
    fireEvent.keyDown(consigne(), { key: 'Enter', ctrlKey: true })
    expect(generateOpening).not.toHaveBeenCalled()
  })

  it('invité ou lecture seule : ni Générer ni consigne', () => {
    renderSlot({ opening: true, target: OPENING, readOnly: true })
    expect(screen.queryByTestId('write-slot-generate')).toBeNull()
    expect(screen.queryByTestId('write-slot-instructions')).toBeNull()
  })
})

describe('WriteSlot au téléphone (story 20.18 lot A, board `Mobile`)', () => {
  let viewport: ViewportMock
  beforeEach(() => {
    viewport = mockViewportWidth(375)
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: SCENE,
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c0', text: 'Réparez.' }] },
        },
      ],
    })
  })

  afterEach(() => {
    viewport.restore()
    useWriteSlotStore.setState(ACTIONS)
    vi.restoreAllMocks()
    vi.mocked(estimateCost).mockResolvedValue({
      prompt_tokens: 12000,
      completion_tokens: 500,
      estimated_cost_usd: 0.05,
      estimated_cost_eur: 0.05,
      provider: 'openai',
      model_id: 'gpt-6.2-sol',
    } as never)
    useWriteSlotStore.getState().reset()
  })

  it('« Générer la suite » pleine largeur de 44 px, l’estimation en € dedans, sans CTRL+↵ ; consigne et taper à 44', async () => {
    const generate = stubAction('generate', vi.fn().mockResolvedValue(true))
    renderSlot()
    expect(screen.getByText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')).toBeInTheDocument()
    expect(generateButton()).toHaveStyle({ width: '100%', minHeight: '44px' })
    expect(generateButton()).not.toHaveTextContent('CTRL+↵')
    expect(screen.queryByText('ou taper directement')).toBeNull()
    expect(consigne()).toHaveStyle({ minHeight: '44px' })
    expect(screen.getByTestId('write-slot-type')).toHaveStyle({ minHeight: '44px' })
    // L'estimation est dans le bouton, avant tout appel, sans modèle ni nombre d'options.
    const estimate = await waitFor(() => {
      const element = screen.getByTestId('write-slot-estimate')
      expect(element).toHaveTextContent(/^≈ 12.500 TOKENS · ≈ 0,05.€$/)
      return element
    })
    expect(generateButton()).toContainElement(estimate)
    expect(generate).not.toHaveBeenCalled()
    fireEvent.click(generateButton())
    expect(generate).toHaveBeenCalledWith(TARGET, expect.anything())
  })

  it('estimation en échec : bouton actif, aucune ligne d’estimation', async () => {
    vi.mocked(estimateCost).mockRejectedValue(new Error('hors service'))
    renderSlot()
    await waitFor(() => expect(estimateCost).toHaveBeenCalled())
    await act(async () => {})
    expect(generateButton()).toBeEnabled()
    expect(screen.queryByTestId('write-slot-estimate')).toBeNull()
  })

  it('en écriture : Garder et Interrompre à 44 px, sans ÉCHAP ; repasser à 900 px rend le rendu de tablette', () => {
    setGeneration({ status: 'streaming' })
    renderSlot()
    expect(screen.getByTestId('write-slot-keep')).toHaveStyle({ height: '44px' })
    expect(screen.getByTestId('write-slot-interrupt')).toHaveStyle({ height: '44px' })
    expect(screen.getByTestId('write-slot-interrupt')).not.toHaveTextContent('ÉCHAP')
    act(() => viewport.setWidth(900))
    expect(screen.getByTestId('write-slot-interrupt')).toHaveStyle({ height: '30px' })
    expect(screen.getByTestId('write-slot-interrupt')).toHaveTextContent('ÉCHAP')
  })
})
