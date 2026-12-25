/**
 * « Relier à… » et « Délier » : popover d'une réponse (par ses puces) et de la suite d'une réplique
 * sans réponse. Même liste, une étape d'annulation, toast au retrait, clavier d'un bout à l'autre.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { graphUndoRedoShortcuts } from '../../../hooks/useGraphToolbar'
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { mockViewportWidth } from '../../../test/mockViewportWidth'
import { documentToGraph } from '../../../utils/documentToGraph'
import { normalizeTestBars } from '../../../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../../../utils/syncDocLayout'
import { mechanicChipItems, type TextCardChoice } from '../../../utils/textCardLayout'
import { toastManager } from '../../../store/toastStore'
import { MechanicChips } from '../mechanics/MechanicChips'
import { NextLinkButton } from './NextLinkButton'

vi.mock('../../../api/flags', () => ({ listFlags: vi.fn().mockResolvedValue({ flags: [], total: 0 }) }))
vi.mock('../../../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))
vi.mock('../../../api/traitCatalog', () => ({ getTraitCatalog: vi.fn().mockResolvedValue({ traits: [] }) }))

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'c0', text: 'Partir.', targetNode: 'END' },
        { choiceId: 'c1', text: 'Forcer.', test: 'Force+Athlétisme:12', testFailureNode: 'node-b' },
        { choiceId: 'c2', text: 'Finir.', targetNode: 'END', intendedEnd: true },
        { choiceId: 'c3', text: 'Perdre.', targetNode: 'node-absente' },
      ],
    },
    { id: 'node-a', title: 'Le marché', speaker: 'Korga', line: 'Combien pour la lame ?' },
    { id: 'node-b', title: 'La dispute', speaker: 'Grish', line: 'Assez !' },
  ],
}

function load() {
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(DOC, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({ nodes, edges, document: DOC, layout, undoStack: [], redoStack: [], hasUnsavedChanges: false })
}

const state = () => useGraphStore.getState()
const docNode = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown> & { id: string }> }).nodes.find((n) => n.id === id)!
const docChoice = (index: number) => (docNode('START').choices as Array<Record<string, unknown>>)[index]

function Shortcuts({ children }: { children: ReactNode }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(false))
  return <>{children}</>
}

function Response({ index }: { index: number }) {
  const choice = useGraphStore((s) => (s.nodes.find((n) => n.id === 'START')!.data.choices as TextCardChoice[])[index])
  return (
    <MechanicChips
      nodeId="START"
      choiceKey={`c${index}`}
      num={`0${index + 1}`}
      items={mechanicChipItems(choice)}
      readOnly={false}
      canAdd
      chipStyle={{}}
      addStyle={{}}
    />
  )
}

const openResponse = (index: number) => {
  const view = render(
    <Shortcuts>
      <Response index={index} />
    </Shortcuts>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter une mécanique' }))
  return view
}
const summaries = () => screen.getAllByTestId('response-link-summary').map((element) => element.textContent)
const linkButton = (subject: string) => screen.getByRole('button', { name: `Relier ${subject} à…` })
const unlinkButton = (subject: string) => screen.queryByRole('button', { name: `Délier ${subject}` })
const search = () => screen.getByRole('combobox')
const optionTexts = () => screen.getAllByRole('option').map((option) => option.textContent)
const lastToast = () => toastManager.getToasts().at(-1)

describe('relier et délier une réponse', () => {
  beforeEach(() => {
    load()
    toastManager.clear()
    useGraphViewStore.setState({ mechanicsPopover: null })
  })

  it('au clavier, par le nom : une étape d’annulation, le focus revient au bouton', async () => {
    const user = userEvent.setup()
    openResponse(0)
    expect(summaries()).toEqual(['à écrire'])
    expect(unlinkButton('la réponse 01')).toBeNull()
    act(() => linkButton('la réponse 01').focus())
    await user.keyboard('{Enter}')
    expect(search()).toHaveFocus()
    expect(search()).toHaveAccessibleName('Relier la réponse 01 à')
    // Ni la réplique elle-même, ni « Fin », ni les barres de test.
    expect(optionTexts()).toEqual([
      'La disputeGrish · Assez ! · node-b',
      'Le marchéKorga · Combien pour la lame ? · node-a',
    ])
    await user.keyboard('marche{Enter}')
    expect(docChoice(0)).toMatchObject({ text: 'Partir.', targetNode: 'node-a' })
    expect(state().edges.some((e) => e.source === 'START' && e.target === 'node-a')).toBe(true)
    expect(state().undoStack).toHaveLength(1)
    expect(summaries()).toEqual(['→ Le marché'])
    expect(linkButton('la réponse 01')).toHaveFocus()
    expect(screen.getByRole('dialog', { name: 'Mécaniques de la réponse' })).toBeInTheDocument()
  })

  it.each([
    ['locuteur', 'korga'],
    ['début du texte', 'combien lame'],
    ['id', 'node-a'],
  ])('se cherche aussi par %s', (_by, term) => {
    openResponse(0)
    fireEvent.click(linkButton('la réponse 01'))
    fireEvent.change(search(), { target: { value: term } })
    expect(optionTexts()).toEqual([expect.stringContaining('Le marché')])
    fireEvent.click(screen.getByRole('option'))
    expect(docChoice(0).targetNode).toBe('node-a')
  })

  it('relier de nouveau à la même réplique ne fait rien ; à une autre, remplace le lien', () => {
    openResponse(0)
    const pick = (term: string) => {
      fireEvent.click(linkButton('la réponse 01'))
      fireEvent.change(search(), { target: { value: term } })
      fireEvent.keyDown(search(), { key: 'Enter' })
    }
    pick('marché')
    pick('marché')
    expect(state().undoStack).toHaveLength(1)
    pick('dispute')
    expect(docChoice(0).targetNode).toBe('node-b')
    expect(state().edges.filter((e) => e.source === 'START' && e.target === 'node-a')).toEqual([])
  })

  it('« Délier » : la réponse redevient à écrire, la réplique reste, toast « Annuler »', () => {
    openResponse(0)
    fireEvent.click(linkButton('la réponse 01'))
    fireEvent.change(search(), { target: { value: 'marché' } })
    fireEvent.keyDown(search(), { key: 'Enter' })
    fireEvent.click(unlinkButton('la réponse 01')!)
    expect(docChoice(0)).toEqual(DOC.nodes[0].choices![0])
    expect(docNode('node-a')).toMatchObject({ title: 'Le marché' })
    expect(summaries()).toEqual(['à écrire'])
    // « Délier » est parti : le focus ne tombe pas sur la page.
    expect(linkButton('la réponse 01')).toHaveFocus()
    expect(lastToast()).toMatchObject({ message: 'Réponse déliée', countdown: true })
    act(() => lastToast()!.actions![0].action())
    expect(docChoice(0).targetNode).toBe('node-a')
  })

  it('réponse testée : une rangée par issue, chacune se relie et se délie', () => {
    openResponse(1)
    expect(summaries()).toEqual(['à écrire', '→ La dispute', 'à écrire', 'à écrire'])
    fireEvent.click(linkButton('l’issue « Réussite » de la réponse 02'))
    fireEvent.change(search(), { target: { value: 'marché' } })
    fireEvent.keyDown(search(), { key: 'Enter' })
    expect(docChoice(1)).toMatchObject({ testSuccessNode: 'node-a', testFailureNode: 'node-b' })
    expect(state().undoStack).toHaveLength(1)
    fireEvent.click(unlinkButton('l’issue « Échec » de la réponse 02')!)
    expect(docChoice(1)).not.toHaveProperty('testFailureNode')
    expect(docChoice(1)).toMatchObject({ testSuccessNode: 'node-a', test: 'Force+Athlétisme:12' })
    expect(lastToast()?.message).toBe('Issue déliée')
  })

  it('fin voulue : la rangée le dit, relier l’efface', () => {
    openResponse(2)
    expect(summaries()).toEqual(['fin voulue'])
    fireEvent.click(linkButton('la réponse 03'))
    fireEvent.change(search(), { target: { value: 'marché' } })
    fireEvent.keyDown(search(), { key: 'Enter' })
    expect(docChoice(2)).toEqual({ choiceId: 'c2', text: 'Finir.', targetNode: 'node-a' })
  })

  it('réplique visée absente de la scène : dit, et se délie', () => {
    openResponse(3)
    expect(summaries()).toEqual(['node-absente · absente de la scène'])
    fireEvent.click(unlinkButton('la réponse 04')!)
    expect(docChoice(3).targetNode).toBe('END')
  })

  it('ÉCHAP ferme la liste, puis le popover', () => {
    openResponse(0)
    fireEvent.click(linkButton('la réponse 01'))
    fireEvent.keyDown(search(), { key: 'Escape' })
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(linkButton('la réponse 01')).toHaveFocus()
    fireEvent.keyDown(linkButton('la réponse 01'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('le bouton referme la liste qu’il a ouverte', async () => {
    const user = userEvent.setup()
    openResponse(0)
    await user.click(linkButton('la réponse 01'))
    expect(search()).toBeInTheDocument()
    await user.click(linkButton('la réponse 01'))
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('CTRL+Z annule le lien depuis le bouton ; dans la recherche, il reste au texte', () => {
    openResponse(0)
    fireEvent.click(linkButton('la réponse 01'))
    fireEvent.change(search(), { target: { value: 'marché' } })
    fireEvent.keyDown(search(), { key: 'Enter' })
    fireEvent.click(linkButton('la réponse 01'))
    fireEvent.keyDown(search(), { key: 'z', ctrlKey: true })
    expect(docChoice(0).targetNode).toBe('node-a')
    fireEvent.keyDown(search(), { key: 'Escape' })
    fireEvent.keyDown(linkButton('la réponse 01'), { key: 'z', ctrlKey: true })
    expect(docChoice(0).targetNode).toBe('END')
  })

  it('au doigt : boutons et champ de 44 px', () => {
    const viewport = mockViewportWidth(800, { coarsePointer: true })
    openResponse(3)
    for (const button of [linkButton('la réponse 04'), unlinkButton('la réponse 04')!]) {
      expect(button.style.minHeight).toBe('44px')
      expect(button.style.minWidth).toBe('44px')
    }
    fireEvent.click(linkButton('la réponse 04'))
    expect((search().parentElement as HTMLElement).style.minHeight).toBe('44px')
    viewport.restore()
  })
})

describe('suite d’une réplique sans réponse', () => {
  const next = () => screen.getByTestId('next-link')
  const popover = () => screen.queryByRole('dialog', { name: 'Suite de la réplique' })

  beforeEach(() => {
    load()
    toastManager.clear()
    useGraphViewStore.setState({ mechanicsPopover: null })
  })

  it('« SUITE → » ouvre la recherche ; relier écrit `nextNode`, délier le retire', () => {
    render(<NextLinkButton nodeId="node-a" showTarget style={{}} />)
    expect(next()).toHaveTextContent('SUITE → À ÉCRIRE')
    fireEvent.click(next())
    expect(within(popover()!).getByRole('combobox')).toHaveFocus()
    // L'ouverture porte le nom de sa carte ; la réplique elle-même n'y est pas.
    expect(optionTexts()).toEqual(['La disputeGrish · Assez ! · node-b', 'OuvertureGrish · Bonjour. · START'])
    fireEvent.change(search(), { target: { value: 'dispute' } })
    fireEvent.keyDown(search(), { key: 'Enter' })
    expect(docNode('node-a').nextNode).toBe('node-b')
    expect(state().undoStack).toHaveLength(1)
    expect(next()).toHaveTextContent('SUITE → La dispute')
    expect(next()).toHaveAccessibleName('Suite de la réplique : La dispute')

    fireEvent.click(unlinkButton('la suite')!)
    expect(docNode('node-a')).not.toHaveProperty('nextNode')
    expect(state().edges.some((e) => e.source === 'node-a')).toBe(false)
    expect(lastToast()?.message).toBe('Suite déliée')
    act(() => lastToast()!.actions![0].action())
    expect(docNode('node-a').nextNode).toBe('node-b')
  })

  it('TAB et MAJ+TAB depuis la recherche : le focus reste dans le popover', async () => {
    const user = userEvent.setup()
    render(<NextLinkButton nodeId="node-a" style={{}} />)
    await user.click(next())
    expect(search()).toHaveFocus()
    await user.tab()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(linkButton('la suite')).toHaveFocus()
    // « Relier à… » est le dernier contrôle : TAB boucle sur le premier.
    await user.tab()
    expect(screen.getByRole('button', { name: 'Fermer la suite de la réplique (ÉCHAP)' })).toHaveFocus()

    await user.click(linkButton('la suite'))
    await user.tab({ shift: true })
    expect(linkButton('la suite')).toHaveFocus()
    expect(popover()).toBeInTheDocument()
  })

  it('un seul popover à la fois ; démonté ou inactif, il se ferme', () => {
    const { rerender, unmount } = render(<NextLinkButton nodeId="node-a" style={{}} />)
    fireEvent.click(next())
    expect(popover()).toBeInTheDocument()
    rerender(<NextLinkButton nodeId="node-a" active={false} style={{}} />)
    expect(popover()).toBeNull()
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    rerender(<NextLinkButton nodeId="node-a" style={{}} />)
    fireEvent.click(next())
    unmount()
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
  })
})
