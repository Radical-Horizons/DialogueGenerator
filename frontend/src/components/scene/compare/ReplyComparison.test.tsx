/**
 * Fenêtre « Comparer deux répliques » (story 12.2) sur le vrai store du graphe : lecture au fil des
 * retouches, liste, clavier, fermeture et focus, sans rien écrire ni demander au serveur.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../../store/graphStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { commitNodeText } from '../../../store/utils/nodeTextField'
import { compareReplies } from '../../../utils/replyComparison'
import { ToastContainer } from '../../shared/Toast'
import { SceneToastRegion } from '../shell/SceneToastRegion'
import { ReplyComparisonWindow } from '../shell/sceneParts'
import { ReplyComparisonHost } from './ReplyComparisonHost'

vi.mock('../../../utils/replyComparison', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../utils/replyComparison')>()
  return { ...actual, compareReplies: vi.fn(actual.compareReplies) }
})
vi.mock('../../../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../../../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: '*Il lève sa masse.* Posez votre lame.',
      choices: [
        { choiceId: 'c1', text: 'La voici.', targetNode: 'node-b' },
        { choiceId: 'c2', text: 'Jamais.', targetNode: 'node-c' },
      ],
    },
    {
      id: 'node-b',
      title: 'La cicatrice',
      speaker: 'Grish',
      line: '*Il lève sa masse.* Posez votre anneau.',
      choices: ['La voici.', 'Jamais.', 'Pourquoi ?', 'Combien ?'].map((text, i) => ({ choiceId: `b${i}`, text })),
    },
    { id: 'node-c', title: 'Refus', speaker: 'Korga', line: 'Échec total.', choices: [{ choiceId: 'x', text: 'Bien.' }] },
  ],
}

const onGoTo = vi.fn()
const comparison = () => useReplyComparisonStore.getState()
const dialog = () => screen.getByRole('dialog')
const row = (label: string) => dialog().querySelector<HTMLElement>(`[data-row="${label}"]`)!
const marks = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('[data-comparison-mark]')).map((mark) => mark.textContent)
const cells = (label: string) => within(row(label)).getAllByRole('cell')

function Scene({ allowed = true }: { allowed?: boolean }) {
  return (
    <>
      <button type="button">Ouvreur</button>
      <div data-testid="scene-header">
        <button type="button">En-tête</button>
      </div>
      <SceneToastRegion />
      <ToastContainer />
      <ReplyComparisonHost allowed={allowed} onGoTo={onGoTo} />
    </>
  )
}

async function open(secondId: string | null = 'node-b') {
  const view = render(<Scene />)
  const opener = screen.getByRole('button', { name: 'Ouvreur' })
  opener.focus()
  act(() => (secondId ? comparison().openPair('START', secondId) : comparison().openPicker('START')))
  await screen.findByRole('dialog')
  return { ...view, opener }
}

describe('Comparer deux répliques', () => {
  beforeAll(async () => {
    await ReplyComparisonWindow.preload()
  })

  beforeEach(async () => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
    await act(async () => {
      await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), 'forge')
    })
  })

  afterEach(() => act(() => comparison().close()))

  it('une rangée par critère, l’état en toutes lettres, les mots sans équivalent des deux côtés', async () => {
    await open()
    expect(dialog()).toHaveAccessibleName('Comparer deux répliques')
    expect(within(dialog()).getByRole('status')).toHaveTextContent('4 LIGNES DIFFÉRENTES SUR 8')
    expect(within(row('LOCUTEUR')).getByRole('rowheader')).toHaveTextContent('IDENTIQUE')
    expect(within(row('RÉPLIQUE')).getByRole('rowheader')).toHaveTextContent('DIFFÉRENT')
    expect(cells('RÉPLIQUE').map(marks)).toEqual([['lame'], ['anneau']])
    expect(marks(row('RÉPONSE 01'))).toEqual([])
    expect(cells('RÉPONSE 03')[0]).toHaveTextContent('Pas de réponse 03')
    expect(cells('RÉPONSE 04')[1]).toHaveTextContent('Combien ?SEULEMENT ICI')
  })

  it('même contenu : dit par une phrase', async () => {
    act(() => {
      for (const field of ['title', 'speaker', 'line'] as const) commitNodeText('node-c', field, 'Pareil')
      for (const field of ['title', 'speaker', 'line'] as const) commitNodeText('START', field, 'Pareil')
      useGraphStore.getState().updateNode('START', {
        data: { ...useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data, choices: [{ choiceId: 'z', text: 'Bien.' }] },
      })
    })
    await open('node-c')
    expect(dialog()).toHaveTextContent(
      'Même contenu : locuteur, titre, texte, réponses et mécaniques sont identiques.',
    )
    expect(within(dialog()).getByRole('status')).toHaveTextContent('MÊME CONTENU')
  })

  it('espaces seulement : DIFFÉRENT et « ESPACES »', async () => {
    act(() => commitNodeText('node-b', 'line', '*Il lève sa masse.*  Posez votre\nlame.'))
    await open()
    expect(within(row('RÉPLIQUE')).getByRole('rowheader')).toHaveTextContent('DIFFÉRENTESPACES')
    expect(marks(row('RÉPLIQUE'))).toEqual([])
  })

  it('retouche et annulation : texte et marques à jour, focus et défilement gardés', async () => {
    await open()
    const region = screen.getByTestId('reply-comparison-rows')
    region.focus()
    region.scrollTop = 120
    act(() => commitNodeText('node-b', 'line', '*Il lève sa masse.* Posez votre lame.'))
    expect(within(row('RÉPLIQUE')).getByRole('rowheader')).toHaveTextContent('IDENTIQUE')
    act(() => useGraphStore.getState().undo())
    expect(cells('RÉPLIQUE').map(marks)).toEqual([['lame'], ['anneau']])
    expect(screen.getByTestId('reply-comparison-rows')).toBe(region)
    expect(region).toHaveFocus()
    expect(region.scrollTop).toBe(120)
  })

  it('refaite seulement si l’une des deux répliques change', async () => {
    const line = Array.from({ length: 900 }, (_, i) => `mot${i}`).join(' ')
    act(() => {
      commitNodeText('START', 'line', line)
      commitNodeText('node-b', 'line', line.replace('mot450', 'autre'))
    })
    await open()
    const calls = vi.mocked(compareReplies).mock.calls.length
    act(() => commitNodeText('node-c', 'line', 'Une autre réplique bouge.'))
    act(() => useGraphStore.getState().updateNodePosition('START', { x: 40, y: 40 }))
    expect(compareReplies).toHaveBeenCalledTimes(calls)
    act(() => commitNodeText('node-b', 'line', line))
    expect(compareReplies).toHaveBeenCalledTimes(calls + 1)
  })

  it('« Comparer avec… » : recherche au clavier, puis la même fenêtre, focus dedans', async () => {
    await open(null)
    const panel = dialog()
    expect(panel).toHaveAccessibleName('Comparer avec une autre réplique')
    const input = screen.getByRole('combobox')
    expect(input).toHaveFocus()
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByTestId('reply-comparison-count')).toHaveTextContent('2 RÉPLIQUES')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[1].id)

    fireEvent.change(input, { target: { value: 'ECHEC' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByTestId('reply-comparison-count')).toHaveTextContent('1 SUR 2 RÉPLIQUES')
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.queryByRole('option')).toBeNull()
    expect(panel).toHaveTextContent('Aucune autre réplique ne contient « zzz ».')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(comparison().secondId).toBeNull()

    fireEvent.change(input, { target: { value: 'cicat' } })
    // Touche restée enfoncée depuis le bouton d'ouverture : ignorée.
    fireEvent.keyDown(input, { key: 'Enter', repeat: true })
    expect(comparison().secondId).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(comparison().secondId).toBe('node-b')
    expect(dialog()).toBe(panel)
    expect(panel).toHaveAccessibleName('Comparer deux répliques')
    expect(panel).toHaveFocus()
  })

  it('choix à la souris', async () => {
    await open(null)
    fireEvent.click(screen.getByRole('option', { name: /Refus/ }))
    expect(comparison().secondId).toBe('node-c')
  })

  it.each([
    ['Fermer', () => fireEvent.click(screen.getByRole('button', { name: /^Fermer/ }))],
    ['ÉCHAP', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
    [
      'le voile',
      () => {
        const veil = screen.getByTestId('reply-comparison-veil')
        fireEvent.mouseDown(veil)
        fireEvent.click(veil)
      },
    ],
  ])('fermer par %s : sélection et focus d’avant', async (_name, close) => {
    act(() => useGraphStore.setState({ selectedNodeId: 'node-c' }))
    const { opener } = await open()
    act(() => close())
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(opener).toHaveFocus())
    expect(useGraphStore.getState().selectedNodeId).toBe('node-c')
  })

  it('un appui commencé dans la fenêtre et relâché sur le voile ne ferme pas', async () => {
    await open()
    fireEvent.mouseDown(screen.getByTestId('reply-comparison-rows'))
    fireEvent.click(screen.getByTestId('reply-comparison-veil'))
    expect(dialog()).toBeInTheDocument()
  })

  it('ouvreur disparu (menu d’une carte) : le focus va à la réplique', async () => {
    const card = document.body.appendChild(document.createElement('article'))
    card.innerHTML = '<div data-block="START"><button data-testid="compare-with-button">Comparer avec…</button></div>'
    const item = document.body.appendChild(document.createElement('button'))
    render(<Scene />)
    item.focus()
    act(() => comparison().openPair('START', 'node-b'))
    await screen.findByRole('dialog')
    item.remove()
    act(() => comparison().close())
    await waitFor(() => expect(card.querySelector('button')).toHaveFocus())
    card.remove()
  })

  it('aucune touche n’atteint la scène ; CTRL+K ne va pas au navigateur', async () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    document.addEventListener('keydown', behind)
    await open()
    for (const key of ['Delete', 'p', 'l', '?', 'Tab']) fireEvent.keyDown(document.activeElement!, { key })
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(fireEvent.keyDown(document.activeElement!, { key: 'k', ctrlKey: true })).toBe(false)
    // Copier un passage reste possible.
    expect(fireEvent.keyDown(document.activeElement!, { key: 'c', ctrlKey: true })).toBe(true)
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', behind)
    document.removeEventListener('keydown', behind)
  })

  it('« aller à » ferme et demande la réplique de sa colonne', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Aller à « La cicatrice »' }))
    expect(onGoTo).toHaveBeenCalledWith('node-b')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('une des deux supprimée : fermée, et dit', async () => {
    await open()
    act(() => useGraphStore.getState().deleteNode('node-b'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      await screen.findByText('Comparaison fermée : une des deux répliques n’existe plus.'),
    ).toBeInTheDocument()
  })

  it('autre scène, ou plus permis (moins de 768 px) : fermée sans message', async () => {
    const { rerender } = await open()
    await act(async () => {
      await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), 'autre')
    })
    expect(comparison().firstId).toBeNull()
    act(() => comparison().openPair('START', 'node-b'))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    rerender(<Scene allowed={false} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(comparison().firstId).toBeNull()
    expect(screen.queryByText(/Comparaison fermée/)).toBeNull()
  })

  it('ouvrir, choisir, aller à, fermer : document, annulation et enregistrement intacts, aucune requête', async () => {
    const send = vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => undefined)
    const fetched = vi.spyOn(globalThis, 'fetch')
    act(() => commitNodeText('START', 'line', 'Une retouche.'))
    const before = useGraphStore.getState()
    await open(null)
    fireEvent.click(screen.getByRole('option', { name: /Refus/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Aller à « Refus »' }))
    act(() => comparison().openPair('START', 'node-b'))
    fireEvent.click(await screen.findByRole('button', { name: /^Fermer/ }))
    // Tout l'état du graphe : document, piles d'annulation, enregistrement, sélection.
    expect(useGraphStore.getState()).toBe(before)
    expect(send).not.toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()
    send.mockRestore()
    fetched.mockRestore()
  })
})
