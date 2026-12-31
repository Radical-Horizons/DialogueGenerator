/**
 * Story 20.18 lot B : densité tactile de la carte sous un pointeur grossier (Epic 18.10).
 *
 * - × de chaque réponse visible sans survol, 44 px, dans sa colonne après le texte (le numéro reste).
 * - « ■ Fin », puces et « + » de 44 px dans la rangée des puces, 8 px entre elles.
 * - « + Réponse » de 44 px.
 * - À la souris : les tailles d'aujourd'hui et le × montré au seul survol.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { useWriteSlotStore } from '../store/writeSlotStore'

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({ id, type, style }: { id?: string; type: string; children?: ReactNode; style?: CSSProperties }) => (
      <i data-testid="handle" data-handle-type={type} data-handle-id={id ?? ''} style={style} />
    ),
  }
})

const DATA = {
  id: 'START',
  speaker: 'Grish',
  title: 'Ouverture',
  line: 'Ah. Une présence.',
  choices: [
    { choiceId: 'c0', text: 'Partir', targetNode: 'END' },
    { choiceId: 'c1', text: 'Forcer la porte', test: 'Force:12', testSuccessNode: 'n1' },
    { choiceId: 'c2', text: 'Rester', targetNode: 'END', intendedEnd: true, traitRequirements: [{ trait: 'Courage', minValue: 2 }] },
  ],
}

/** `(pointer: coarse)` selon `coarse` ; toute largeur ≥ 768 px (ni téléphone, ni écart de mise en page). */
function stubPointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse') ? coarse : query.includes('min-width'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function StoreCard() {
  const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
  const props = { id: 'START', data, selected: true } as unknown as ComponentProps<typeof TextCardNode>
  return <TextCardNode {...props} />
}

const renderCard = () =>
  render(
    <ReactFlowProvider>
      <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
        <StoreCard />
      </div>
    </ReactFlowProvider>
  )

const rows = () => screen.getAllByTestId('text-card-choice')
const removeButton = (num: string) => screen.getByRole('button', { name: `Supprimer la réponse ${num}` })
const endButton = () => screen.getByRole('button', { name: 'Fin : terminer la scène sur la réponse 01' })

describe('TextCardNode — densité tactile (story 20.18 lot B)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    openScene({
      nodes: [
        { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: DATA },
        { id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'n1', line: 'x' } },
      ],
      selectedNodeId: 'START',
      selectedNodeIds: ['START'],
      canEditDocument: true,
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    useWriteSlotStore.getState().reset()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('au doigt : × visible sans survol, 44 px, dans sa colonne ; le numéro reste', () => {
    stubPointer(true)
    renderCard()
    for (const num of ['01', '02', '03']) {
      const remove = removeButton(num)
      expect(remove.style.opacity).toBe('1')
      expect(remove.style.pointerEvents).toBe('auto')
      expect(remove.style.width).toBe('44px')
      expect(remove.style.height).toBe('44px')
      expect(remove.style.position).not.toBe('absolute')
      expect(remove.style.gridColumn).toBe('3')
    }
    expect(within(rows()[0]).getByText('01')).toBeInTheDocument()
    // La carte porte une réponse testée : chaque réponse réserve la colonne des issues, que celle
    // du × précède pour que leurs ports restent au bord.
    expect(rows()[0].style.gridTemplateColumns).toMatch(/^22px minmax\(0, 1fr\) 44px \d+px$/)
    expect(within(rows()[1]).getByTestId('text-card-outcome-column').style.gridColumn).toBe('4')
  })

  it('au doigt : « ■ Fin », puces et « + » de 44 px dans la rangée des puces, 8 px entre elles', () => {
    stubPointer(true)
    renderCard()
    const end = endButton()
    expect(end.style.height).toBe('44px')
    expect(end.style.opacity).toBe('1')
    expect(end.style.position).not.toBe('absolute')
    const chipsRow = within(rows()[0]).getByTestId('mechanic-chips')
    expect(chipsRow).toContainElement(end)
    expect(chipsRow.style.gap).toBe('8px')
    expect(within(chipsRow).getByRole('button', { name: 'Ajouter une mécanique' }).style.height).toBe('44px')
    const third = within(rows()[2])
    expect(third.getAllByTestId('mechanic-chip')[0].style.height).toBe('44px')
    expect(third.getByTestId('intended-end-chip').style.height).toBe('44px')
    expect(screen.getByRole('button', { name: '+ Réponse' }).style.height).toBe('44px')
  })

  it('pied « à valider » : boutons et consigne de 44 px au doigt, 26 à la souris', () => {
    const pending = { ...DATA, status: 'pending' }
    openScene({ documentId: 'forge', nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: pending }] })
    const names = ['Garder', 'Régénérer', 'Rejeter', 'Consigne']
    const heights = () => names.map((name) => screen.getByRole('button', { name }).style.height)
    stubPointer(true)
    const { unmount } = renderCard()
    expect(heights()).toEqual(['44px', '44px', '44px', '44px'])
    fireEvent.click(screen.getByRole('button', { name: 'Consigne' }))
    expect(screen.getByTestId('redo-instructions').style.minHeight).toBe('44px')
    act(() => useWriteSlotStore.getState().closeRedoInstructions('START'))
    unmount()
    stubPointer(false)
    renderCard()
    expect(heights()).toEqual(['26px', '26px', '26px', '26px'])
  })

  it('au doigt : le × supprime sans survol', () => {
    stubPointer(true)
    renderCard()
    fireEvent.click(removeButton('01'))
    expect((useGraphStore.getState().nodes[0].data.choices as unknown[]).length).toBe(2)
  })

  it('« SUITE → » d’une réplique sans réponse : 44 px au doigt', () => {
    stubPointer(true)
    openScene({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...DATA, choices: [] } }],
    })
    renderCard()
    expect(screen.getByTestId('next-link').style.height).toBe('44px')
  })

  it('à la souris : tailles d’aujourd’hui, × et « ■ Fin » au seul survol', () => {
    stubPointer(false)
    renderCard()
    const remove = removeButton('01')
    expect(remove.style.opacity).toBe('0')
    expect(remove.style.pointerEvents).toBe('none')
    expect(remove.style.width).toBe('24px')
    expect(remove.style.position).toBe('absolute')
    expect(rows()[0].style.gridTemplateColumns).toMatch(/^22px minmax\(0, 1fr\) \d+px$/)
    const end = endButton()
    expect(end.style.height).toBe('24px')
    expect(end.style.position).toBe('absolute')
    const chipsRow = within(rows()[0]).getByTestId('mechanic-chips')
    expect(chipsRow).not.toContainElement(end)
    expect(chipsRow.style.gap).toBe('5px')
    expect(within(chipsRow).getByRole('button', { name: 'Ajouter une mécanique' }).style.height).toBe('24px')
    expect(screen.getByRole('button', { name: '+ Réponse' }).style.height).toBe('30px')
    fireEvent.mouseEnter(rows()[0])
    expect(removeButton('01').style.opacity).toBe('1')
  })
})
