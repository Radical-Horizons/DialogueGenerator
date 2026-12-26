/**
 * Story 20.13 : CTRL+K sur une sélection du champ, diff dessiné dans le texte rendu, TAB,
 * CTRL+→ et ÉCHAP pendant la proposition, CTRL+Z après. Store du graphe réel, API simulée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useGraphStore } from '../../../store/graphStore'
import { useRewriteStore } from '../../../store/rewriteStore'
import { DialogueLineField } from '../DialogueLineField'
import { DialogueChoiceField } from '../DialogueChoiceField'
import { REWRITE_LABELS } from './rewriteLabels'
import { rewriteFieldFor } from './rewriteRegistry'

const media = vi.hoisted(() => ({ tablet: true }))
vi.mock('../../../hooks/useMediaQuery', () => ({ useMediaQuery: () => media.tablet }))

const rewriteSpan = vi.fn()
vi.mock('../../../api/graphRewrite', () => ({
  rewriteSpan: (...args: unknown[]) => rewriteSpan(...args),
  estimateRewriteSpan: vi.fn().mockResolvedValue({
    prompt_tokens: 2000,
    completion_tokens: 300,
    estimated_cost_usd: 0.005,
    estimated_cost_eur: 0.0046,
    model_id: 'm',
  }),
}))

const LINE = '*Il pose la lime.* Vous ne cédez pas la toile, Maîtresse.'
const SPAN = 'pas la toile'
const START = LINE.indexOf(SPAN)

function dialogueNode(): Node {
  return {
    id: 'N1',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: {
      id: 'N1',
      title: '',
      speaker: 'PNJ',
      line: LINE,
      choices: [{ choiceId: 'c1', text: 'Je la garde.', targetNode: 'END' }],
    },
  }
}

const lineInStore = () => useGraphStore.getState().nodes[0].data.line as string
const ctrl = (key: string, code: string) => fireEvent.keyDown(window, { key, code, ctrlKey: true })

async function openOnSelection(): Promise<void> {
  fireEvent.click(screen.getByTestId('dialogue-line-read'))
  const field = screen.getByRole('textbox', { name: 'Texte de la réplique' }) as HTMLTextAreaElement
  field.setSelectionRange(START, START + SPAN.length)
  ctrl('k', 'KeyK')
  await screen.findByRole('dialog', { name: REWRITE_LABELS.dialog })
}

async function launch(): Promise<void> {
  rewriteSpan.mockResolvedValueOnce({
    variants: ['rien', 'rien du tout', 'aucune toile'],
    call_id: 'call',
    cost_usd: 0.002,
    cost_eur: 0.0018,
    model_id: 'm',
  })
  fireEvent.keyDown(screen.getByRole('textbox', { name: REWRITE_LABELS.instruction }), { key: 'Enter' })
  await screen.findByTestId('rewrite-actions')
}

describe('Réécrire une sélection — champ (story 20.13)', () => {
  beforeEach(() => {
    media.tablet = true
    rewriteSpan.mockReset()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [dialogueNode()],
      edges: [],
      undoStack: [],
      redoStack: [],
      dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'scene-a' },
    })
  })

  afterEach(() => {
    act(() => useRewriteStore.getState().close())
    cleanup()
  })

  it('CTRL+K sur une sélection : champ fermé, plage teintée, carte de consigne et estimation', async () => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    expect(screen.queryByRole('textbox', { name: 'Texte de la réplique' })).toBeNull()
    const range = document.querySelector('[data-rewrite="range"]')
    expect(range?.textContent).toBe(SPAN)
    expect(screen.getByRole('textbox', { name: REWRITE_LABELS.instruction })).toHaveFocus()
    await waitFor(() => expect(screen.getByTestId('rewrite-estimate').textContent).toMatch(/^≈ 2\D?300 TOKENS · ≈ .+€ · ↵ LANCER$/))
  })

  it('CTRL+K sur une sélection du texte rendu : positions brutes par projection', async () => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    const speech = screen.getByTestId('dialogue-line-read').querySelector('[data-segment="speech"]')!
    const textNode = speech.firstChild!
    const blockText = textNode.textContent!
    const range = document.createRange()
    range.setStart(textNode, blockText.indexOf(SPAN))
    range.setEnd(textNode, blockText.indexOf(SPAN) + SPAN.length)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    ctrl('k', 'KeyK')
    await screen.findByRole('dialog', { name: REWRITE_LABELS.dialog })
    expect(useRewriteStore.getState().active).toMatchObject({ field: 'line', start: START, end: START + SPAN.length })
    selection.removeAllRanges()
  })

  it('CTRL+K sans sélection ne réécrit rien (la palette garde la touche)', () => {
    const palette = vi.fn()
    window.addEventListener('keydown', palette)
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    const field = screen.getByRole('textbox', { name: 'Texte de la réplique' }) as HTMLTextAreaElement
    field.setSelectionRange(3, 3)
    ctrl('k', 'KeyK')
    expect(useRewriteStore.getState().active).toBeNull()
    expect(palette).toHaveBeenCalled()
    window.removeEventListener('keydown', palette)
  })

  it('lecture seule ou téléphone : aucun geste de réécriture', () => {
    media.tablet = false
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    const field = screen.getByRole('textbox', { name: 'Texte de la réplique' }) as HTMLTextAreaElement
    field.setSelectionRange(START, START + SPAN.length)
    ctrl('k', 'KeyK')
    expect(useRewriteStore.getState().active).toBeNull()
  })

  it('↵ lance : diff dans le texte, ‹ 1/3 ›, coût ; TAB accepte, CTRL+Z rend la proposition', async () => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    await launch()
    expect(screen.getByTestId('rewrite-index').textContent).toBe('1/3')
    expect(document.querySelector('del[data-rewrite="del"]')?.textContent).toBe(SPAN)
    expect(document.querySelector('ins[data-rewrite="ins"]')?.textContent).toBe('rien')
    expect(screen.getByTestId('rewrite-cost').textContent).toMatch(/€/)
    expect(lineInStore()).toBe(LINE)

    fireEvent.keyDown(window, { key: 'Tab' })
    expect(lineInStore()).toBe(LINE.replace(SPAN, 'rien'))
    expect(screen.getByRole('status').textContent).toContain(REWRITE_LABELS.replaced)
    expect(document.querySelector('[data-rewrite="accepted"]')?.textContent).toBe('rien')

    ctrl('z', 'KeyZ')
    expect(lineInStore()).toBe(LINE)
    expect(screen.getByTestId('rewrite-actions')).toBeInTheDocument()
  })

  it('CTRL+→ accepte le changement suivant ; ÉCHAP refuse et « Revoir la proposition » la réaffiche', async () => {
    rewriteSpan.mockResolvedValueOnce({
      variants: ['plus la toile, Maîtresse'],
      call_id: null,
      cost_usd: 0,
      cost_eur: 0,
      model_id: 'm',
    })
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    fireEvent.keyDown(screen.getByRole('textbox', { name: REWRITE_LABELS.instruction }), { key: 'Enter' })
    await screen.findByTestId('rewrite-actions')
    ctrl('ArrowRight', 'ArrowRight')
    expect(lineInStore()).toBe(LINE.replace('pas la toile', 'plus la toile'))
    expect(document.querySelector('[data-rewrite="accepted"]')?.textContent).toBe('plus')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(lineInStore()).toBe(LINE)
    expect(screen.getByRole('status').textContent).toContain(REWRITE_LABELS.refused)
    fireEvent.click(screen.getByRole('button', { name: REWRITE_LABELS.review }))
    expect(screen.getByTestId('rewrite-actions')).toBeInTheDocument()
  })

  it('pendant la proposition, un clic dans le texte n’ouvre pas le champ', async () => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    await launch()
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    expect(screen.queryByRole('textbox', { name: 'Texte de la réplique' })).toBeNull()
  })

  it.each([
    ['un clic', () => fireEvent.click(screen.getByTestId('dialogue-line-read'))],
    ['ENTRÉE', () => fireEvent.keyDown(screen.getByTestId('dialogue-line-read'), { key: 'Enter' })],
  ])('proposition acceptée, %s dans le texte : le pied s’en va et le champ s’ouvre sur le texte écrit', async (_name, openAgain) => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    await launch()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(screen.getByTestId('rewrite-done')).toBeInTheDocument()
    openAgain()
    expect(screen.queryByTestId('rewrite-done')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Texte de la réplique' })).toHaveValue(LINE.replace(SPAN, 'rien'))
    expect(useRewriteStore.getState().active).toBeNull()
  })

  it('pendant la proposition, ENTRÉE sur le texte ne l’ouvre pas non plus', async () => {
    render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    await launch()
    fireEvent.keyDown(screen.getByTestId('dialogue-line-read'), { key: 'Enter' })
    expect(screen.queryByRole('textbox', { name: 'Texte de la réplique' })).toBeNull()
    expect(useRewriteStore.getState().active?.status).toBe('proposal')
  })

  it('le champ disparaît pendant une réécriture : elle se ferme sans rien écrire', async () => {
    const { unmount } = render(<DialogueLineField nodeId="N1" readOnly={false} />)
    await openOnSelection()
    unmount()
    expect(useRewriteStore.getState().active).toBeNull()
    expect(lineInStore()).toBe(LINE)
  })

  it('« Corriger » d’une note : le champ s’ouvre, la plage choisie, bornée au texte ; refusé par l’hôte, non', () => {
    let allowed = false
    render(<DialogueLineField nodeId="N1" readOnly={false} canStartEditing={() => allowed} />)
    const entry = rewriteFieldFor('N1', 'line', null)!
    expect(entry.editRange!(START, START + SPAN.length)).toBe(false)
    expect(screen.queryByRole('textbox')).toBeNull()
    allowed = true
    act(() => void entry.editRange!(START, LINE.length + 50))
    const field = screen.getByRole('textbox', { name: 'Texte de la réplique' }) as HTMLTextAreaElement
    expect(field).toHaveFocus()
    expect([field.selectionStart, field.selectionEnd]).toEqual([START, LINE.length])
  })

  it('réponse : CTRL+K sur la sélection vise la réponse', async () => {
    render(<DialogueChoiceField nodeId="N1" choiceKey="c1" readOnly={false} label="Réponse 01" variant="script" />)
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    const field = screen.getByRole('textbox', { name: 'Réponse 01' }) as HTMLTextAreaElement
    field.setSelectionRange(3, 5)
    ctrl('k', 'KeyK')
    await screen.findByRole('dialog', { name: REWRITE_LABELS.dialog })
    expect(useRewriteStore.getState().active).toMatchObject({ field: 'choice', choiceKey: 'c1', start: 3, end: 5 })
  })
})
