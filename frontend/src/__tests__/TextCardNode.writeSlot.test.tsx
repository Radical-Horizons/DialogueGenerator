/**
 * Emplacement à écrire dans le Graphe (story 20.11 lot B) : « À ÉCRIRE » d'une réponse sans test
 * ouvre la carte pointillée à droite (plus le panneau IA), ÉCHAP la referme et rend le focus à la
 * carte, « taper » crée la réplique reliée, une génération lancée ailleurs s'y voit, teinte
 * « généré » tant que le texte est celui reçu, coût réel au pied À VALIDER. « 4 ISSUES · À ÉCRIRE »
 * ouvre l'emplacement de groupe (lot D) : consigne commune, pas de frappe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { generatedKey, writeSlotKey } from '../store/writeSlot/model'
import { slotChildPosition } from '../store/writeSlot/targets'
import { EMPTY_GENERATION_DRAFT } from '../api/graphGenerationJobs'

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  estimateCost: vi.fn().mockResolvedValue({
    prompt_tokens: 12000,
    completion_tokens: 500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.05,
    provider: 'openai',
    model_id: 'gpt-6.2-sol',
  }),
}))

vi.mock('../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({ id, type, children }: { id?: string; type: string; children?: ReactNode; style?: CSSProperties }) => (
      <i data-testid="handle" data-handle-type={type} data-handle-id={id ?? ''}>
        {children}
      </i>
    ),
  }
})

const SCENE = 'forge'
const data = {
  id: 'START',
  speaker: 'Grish',
  title: 'Ouverture',
  line: 'Bonjour.',
  choices: [
    { choiceId: 'c0', text: 'Réparez.', targetNode: 'END' },
    { choiceId: 'c1', text: 'Forcez.', test: 'Force:12' },
  ],
}

function StoreCard({ id = 'START' }: { id?: string }) {
  const nodeData = useGraphStore((state) => state.nodes.find((n) => n.id === id)?.data)
  const selected = useGraphStore((state) => state.selectedNodeIds.includes(id))
  const props = { id, data: nodeData, selected } as unknown as ComponentProps<typeof TextCardNode>
  return (
    <div className="react-flow__node dg-text-card" tabIndex={0} data-id={id}>
      <TextCardNode {...props} />
    </div>
  )
}

function renderCard() {
  return render(
    <MemoryRouter>
      <ReactFlowProvider>
        <StoreCard />
      </ReactFlowProvider>
    </MemoryRouter>,
  )
}

const slotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }

describe('TextCardNode — emplacement à écrire (story 20.11 lot B)', () => {
  beforeEach(() => {
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    openScene({
      documentId: SCENE,
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data }],
      canEditDocument: true,
      selectedNodeId: null,
      selectedNodeIds: [],
    })
    useGraphViewStore.setState({ zoomTier: 'read' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  afterEach(() => useWriteSlotStore.getState().reset())

  it('« À ÉCRIRE » d’une réponse sans test : emplacement à droite, carte sélectionnée et écrite, pas de panneau', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : la suite de la réponse 01' }))
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
    expect(screen.getByTestId('graph-node-content')).toHaveAttribute('data-tier', 'write')
    const slot = screen.getByTestId('card-write-slot')
    expect(slot).toHaveTextContent('SUITE · RÉP. 01')
    expect(slot).toHaveClass('nodrag', 'nowheel', 'nopan')
    expect(screen.getByTestId('write-slot-instructions')).toHaveFocus()
  })

  it('« 4 ISSUES · À ÉCRIRE » : emplacement de groupe, consigne commune, aucune frappe directe (lot D)', async () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : les 4 issues de la réponse 02' }))
    expect(useWriteSlotStore.getState().graphSlot).toMatchObject({
      dialogueId: SCENE,
      target: { parentNodeId: 'START', choiceIndex: 1, outcome: null },
    })
    const slot = screen.getByTestId('card-write-slot')
    expect(slot).toHaveTextContent('4 ISSUES · RÉP. 02')
    expect(within(slot).queryByTestId('write-slot-type')).toBeNull()
    expect(within(slot).getByTestId('write-slot-generate')).toHaveTextContent('Générer les issues')
    expect(within(slot).getByTestId('write-slot-instructions')).toHaveFocus()
    expect(await within(slot).findByTestId('write-slot-estimate')).toHaveTextContent('4 ISSUES')
  })

  it('ÉCHAP au repos : l’emplacement se ferme, le focus revient à la carte', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : la suite de la réponse 01' }))
    fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key: 'Escape' })
    expect(screen.queryByTestId('card-write-slot')).toBeNull()
    expect(useWriteSlotStore.getState().graphSlot).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('graph-node-content').closest('.react-flow__node'))
  })

  it('taper : réplique vide créée et reliée à la réponse, emplacement refermé, aucun appel', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : la suite de la réponse 01' }))
    fireEvent.click(screen.getByTestId('write-slot-type'))
    const choice = (useGraphStore.getState().nodes.find((n) => n.id === 'START')?.data?.choices as Array<{ targetNode?: string }>)[0]
    const created = useGraphStore.getState().nodes.find((n) => n.id === choice.targetNode)
    expect(created?.data).toMatchObject({ line: '', speaker: 'Grish' })
    expect(useWriteSlotStore.getState().graphSlot).toBeNull()
  })

  it('génération lancée depuis le Script : même état sur la carte (EN ÉCRITURE, texte reçu)', () => {
    act(() =>
      useWriteSlotStore.setState({
        generations: {
          [writeSlotKey(SCENE, slotTarget)]: {
            runId: 1,
            kind: 'continuation',
            opening: false,
            choiceKey: null,
            nodeId: null,
            replaceIndex: null,
            status: 'streaming',
            dialogueId: SCENE,
            target: slotTarget,
            instructions: 'x',
            jobId: 'job-1',
            draft: { ...EMPTY_GENERATION_DRAFT, line: 'Je pars' },
            trace: '',
            costEngagedUsd: 0.01,
            receivedTokens: 12,
            expectedTokens: null,
            startedAt: Date.now(),
            error: null,
            result: null,
            keepOnStop: false,
            streamUrl: null,
            resumed: false,
          },
        },
      }),
    )
    renderCard()
    const slot = screen.getByTestId('card-write-slot')
    expect(slot).toHaveTextContent('EN ÉCRITURE')
    expect(slot).toHaveTextContent('Je pars')
  })

  it('teinte « généré » tant que le texte est celui reçu ; retouché, elle part, le coût réel reste', () => {
    useGraphViewStore.setState({ zoomTier: 'write' })
    openScene({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...data, status: 'pending' } }],
    })
    act(() =>
      useWriteSlotStore.setState({
        generated: {
          [generatedKey(SCENE, 'START')]: {
            line: 'Bonjour.',
            choices: { c0: 'Réparez.', c1: 'Autre texte' },
            durationMs: 11_000,
            costUsd: 0.02,
          },
        },
      }),
    )
    renderCard()
    const line = screen.getByTestId('text-card-line')
    expect(line.querySelector('[data-generated]')).not.toBeNull()
    const choices = screen.getAllByTestId('text-card-choice')
    expect(choices[0].querySelector('[data-generated]')).not.toBeNull()
    expect(choices[1].querySelector('[data-generated]')).toBeNull()
    expect(screen.getByTestId('text-card-generated-cost').textContent).toMatch(/GÉNÉRÉ EN 11 S · 0,02\s\$/)

    act(() => useGraphStore.getState().updateNode('START', { data: { ...data, status: 'pending', line: 'Bonjour, vous.' } }))
    expect(screen.getByTestId('text-card-line').querySelector('[data-generated]')).toBeNull()
    expect(screen.getByTestId('text-card-generated-cost')).toBeInTheDocument()
  })

  it('invité : « À ÉCRIRE » se lit, aucun emplacement', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
    renderCard()
    expect(screen.queryByRole('button', { name: 'À écrire : la suite de la réponse 01' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'À écrire : les 4 issues de la réponse 02' })).toBeNull()
    expect(screen.getAllByTestId('text-card-to-write').map((el) => el.tagName)).not.toContain('BUTTON')
    expect(screen.queryByTestId('card-write-slot')).toBeNull()
  })

  it('au palier « lire » : réplique et réponse reçues teintées, réponse retouchée non', () => {
    act(() =>
      useWriteSlotStore.setState({
        generated: {
          [generatedKey(SCENE, 'START')]: {
            line: 'Bonjour.',
            choices: { c0: 'Réparez.', c1: 'Autre texte' },
            durationMs: 4000,
            costUsd: 0.01,
          },
        },
      }),
    )
    renderCard()
    expect(screen.getByTestId('graph-node-content')).toHaveAttribute('data-tier', 'read')
    expect(screen.getByText('Bonjour.').closest('[data-generated]')).not.toBeNull()
    const choices = screen.getAllByTestId('text-card-choice')
    expect(choices[0].querySelector('[data-generated]')).toHaveTextContent('Réparez.')
    expect(choices[1].querySelector('[data-generated]')).toBeNull()
  })

  it('touches : la carte ne voit ni ENTRÉE ni flèches ni suppression, les raccourcis globaux passent', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : la suite de la réponse 01' }))
    const seen: string[] = []
    const listener = (event: KeyboardEvent) => seen.push(event.key)
    window.addEventListener('keydown', listener)
    try {
      for (const key of ['Enter', ' ', 'ArrowLeft', 'Delete', 'Backspace']) {
        fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key })
      }
      fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key: 'k', ctrlKey: true })
      // Générer en lot, pendant que l'emplacement a le focus.
      fireEvent.keyDown(screen.getByTestId('write-slot-instructions'), { key: 'Enter', ctrlKey: true, shiftKey: true })
    } finally {
      window.removeEventListener('keydown', listener)
    }
    expect(seen).toEqual(['k', 'Enter'])
  })

  it('placé là où la suite de la réponse sera posée (cartes de la scène), pas sur la colonne suivante', () => {
    openScene({
      layout: { nodes: {} },
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 100, y: 40 }, data }],
    })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'À écrire : la suite de la réponse 01' }))
    const child = slotChildPosition(useGraphStore.getState(), { parentNodeId: 'START', choiceIndex: 0 })
    expect(child).toBeDefined()
    const block = screen.getByTestId('card-write-slots')
    expect(block.style.left).toBe(`${child!.x - 100}px`)
    expect(block.style.top).toBe(`${child!.y - 40}px`)
  })
})

describe('TextCardNode — options sur la carte (story 20.11 lot C, board Gestes 03)', () => {
  const option = (line: string, callId: string) => ({
    title: 'Ouverture',
    line,
    choices: data.choices as Record<string, unknown>[],
    instructions: '',
    costUsd: 0.02,
    durationMs: 3000,
    callId,
    received: { line, choices: {} },
  })

  beforeEach(() => {
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    openScene({
      documentId: SCENE,
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...data, status: 'pending', line: 'Deux.' } }],
      canEditDocument: true,
      selectedNodeId: null,
      selectedNodeIds: [],
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    useWriteSlotStore.setState({
      replies: {
        [generatedKey(SCENE, 'START')]: {
          dialogueId: SCENE,
          nodeId: 'START',
          source: { kind: 'opening', speaker: 'Grish' },
          options: [option('Un.', 'call-1'), option('Deux.', 'call-2')],
          shown: 1,
          folded: false,
        },
      },
    })
  })

  afterEach(() => useWriteSlotStore.getState().reset())

  it('« ‹ n/N › » dans l’en-tête, mêmes actions au pied À VALIDER ; parcourir écrit l’option dans la carte', () => {
    renderCard()
    expect(screen.getByTestId('reply-options-counter')).toHaveTextContent('2/2')
    expect(screen.getByRole('button', { name: 'Option suivante' })).toHaveAttribute('aria-disabled', 'true')
    const footer = screen.getByTestId('text-card-pending-actions')
    expect(Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Garder',
      'Réessayer',
      'Variante',
      'Rejeter',
      'Consigne',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Option précédente' }))
    expect(screen.getByTestId('reply-options-counter')).toHaveTextContent('1/2')
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Un.')
  })

  it('réplique reçue : « Garder » prend le focus s’il est libre ; ← → passent d’une option à l’autre sans bouger la carte', () => {
    const arrived = () => ({ arrivedReply: { key: generatedKey(SCENE, 'START'), at: Date.now() } })
    const field = document.body.appendChild(document.createElement('textarea'))
    field.focus()
    renderCard()
    act(() => useWriteSlotStore.setState(arrived()))
    expect(field).toHaveFocus()
    field.remove()
    act(() => useWriteSlotStore.setState({ arrivedReply: null }))
    act(() => useWriteSlotStore.setState(arrived()))
    expect(screen.getByTestId('reply-option-keep')).toHaveFocus()

    // Resté sur « Variante » après l'avoir lancée : ↵ en paierait une autre.
    screen.getByTestId('reply-option-variant').focus()
    act(() => useWriteSlotStore.setState({ arrivedReply: null }))
    act(() => useWriteSlotStore.setState(arrived()))
    expect(screen.getByTestId('reply-option-keep')).toHaveFocus()

    const pan = vi.fn()
    window.addEventListener('keydown', pan)
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Un.')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Deux.')
    window.removeEventListener('keydown', pan)
    expect(pan).not.toHaveBeenCalled()
  })

  it('réplique validée qu’on régénère : les actions d’option sont au pied, même sans À VALIDER', () => {
    openScene({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...data, status: 'accepted', line: 'Deux.' } }],
    })
    renderCard()
    const footer = screen.getByTestId('text-card-pending-actions')
    expect(within(footer).getByRole('button', { name: /Garder/ })).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: /Variante/ })).toBeInTheDocument()
  })

  it('invité : ni compteur ni actions', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
    renderCard()
    expect(screen.queryByTestId('reply-options-counter')).toBeNull()
    expect(screen.queryByTestId('text-card-pending-actions')).toBeNull()
  })
})
