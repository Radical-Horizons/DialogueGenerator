/**
 * Vue Script (story 20.6, lot A) : suivre, issue, Écrire (un CTRL+Z), invité, renvoi, noms
 * accessibles, fil replié, chargement, chemin gardé. Store du graphe réel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useState } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useAuthStore } from '../../../store/authStore'
import { scriptPathStorageKey, useScriptPathStore } from '../../../store/scriptPathStore'
import { ScriptView, type ScriptViewProps } from './ScriptView'
import type { SceneTier } from '../shell/useSceneBinderLayout'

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

const SCENE = 'e2e-forge'

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour. *Il incline sa masse.* Vous voilà.',
      choices: [
        {
          choiceId: 'c-test',
          text: 'Réparez.',
          test: 'Raison+Artisanat:12',
          testSuccessNode: 'node-a',
          testFailureNode: 'node-f',
          respectDelta: -1,
        },
        { choiceId: 'c-b', text: 'Vers B.', targetNode: 'node-b' },
        { choiceId: 'c-vide', text: '' },
      ],
    },
    {
      id: 'node-a',
      title: 'Réussite',
      speaker: 'Grish',
      line: 'Bien.',
      status: 'accepted',
      choices: [
        { choiceId: 'c-a1', text: 'Encore.' },
        { choiceId: 'c-a2', text: 'Retour.', targetNode: 'START' },
      ],
    },
    { id: 'node-f', title: 'Échec', speaker: 'Grish', line: 'Raté.', status: 'pending', choices: [{ choiceId: 'c-f1', text: 'Tant pis.' }] },
    { id: 'node-b', title: 'Branche B', speaker: 'Korga', line: 'B.', choices: [{ choiceId: 'c-b1', text: 'Fin.' }] },
  ],
}

async function loadDoc(doc: unknown = DOC) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(doc), SCENE)
  })
}

function Harness({ tier, loaded = true, replyCount = 4 }: { tier: SceneTier; loaded?: boolean; replyCount?: number }) {
  const [crumb, setCrumb] = useState<HTMLDivElement | null>(null)
  const [tools, setTools] = useState<HTMLDivElement | null>(null)
  const props: ScriptViewProps = { sceneId: SCENE, loaded, replyCount, tier, crumbSlot: crumb, threadSlot: tools }
  return (
    <>
      <div data-testid="crumb-slot" ref={setCrumb} />
      <div data-testid="tools-slot" ref={setTools} />
      <ScriptView {...props} />
    </>
  )
}

function renderScript(tier: SceneTier = 'wide', extra: { loaded?: boolean; replyCount?: number } = {}) {
  return render(
    <MemoryRouter>
      <Harness tier={tier} {...extra} />
    </MemoryRouter>,
  )
}

const block = (name: RegExp | string) => screen.getByRole('article', { name })
const blockIds = () => screen.queryAllByRole('article').map((a) => a.getAttribute('data-block'))
const docNodes = () => (useGraphStore.getState().document as { nodes: Array<Record<string, unknown>> }).nodes

function setWriter() {
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
}

describe('ScriptView (story 20.6, lot A)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(scriptPathStorageKey(SCENE))
    useScriptPathStore.getState().reset()
    useGraphStore.getState().resetGraph()
    setWriter()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('déroule le chemin par défaut : réponse 01, issue RÉUSSITE ; noms accessibles, état, fil d’Ariane', async () => {
    await loadDoc()
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(block('Réplique Ouverture de Grish')).toBeInTheDocument()
    const success = block('Réplique Réussite de Grish')
    expect(within(success).getByText('RÉPONSE 01 · RÉUSSITE')).toBeInTheDocument()
    expect(within(success).getByText('VALIDÉ')).toBeInTheDocument()
    expect(screen.getByTestId('script-crumb')).toHaveTextContent('START › 01 › RÉUSSITE › 01')

    const opening = block('Réplique Ouverture de Grish')
    expect(within(opening).getByText('PJ — 3 RÉPONSES')).toBeInTheDocument()
    expect(within(opening).getByText('RESPECT −1')).toBeInTheDocument()
    expect(within(opening).getByText('Réponse vide')).toBeInTheDocument()
    expect(within(opening).getByRole('button', { name: 'Suivre la réponse 03 · ▲ RÉPONSE VIDE' })).toBeInTheDocument()
    // Réponse testée suivie : l'état dit l'issue, le sélecteur est là.
    expect(within(opening).getByRole('button', { name: 'Suivre la réponse 01 · RÉUSSITE' })).toBeInTheDocument()
    const selector = within(opening).getByRole('group', { name: 'Issue du test à suivre' })
    expect(within(selector).getByRole('button', { name: 'RÉUSSITE' })).toHaveAttribute('aria-pressed', 'true')

    const slot = screen.getByRole('region', { name: 'Suite à écrire' })
    expect(within(slot).getByText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')).toBeInTheDocument()
    expect(within(slot).getByRole('button', { name: /Écrire la réplique de Grish…/ })).toBeInTheDocument()
  })

  it('suivre une autre réponse tronque le chemin et le garde (vue changée, rechargement)', async () => {
    await loadDoc()
    const view = renderScript()
    fireEvent.click(within(block('Réplique Ouverture de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(blockIds()).toEqual(['START', 'node-b'])
    expect(within(block('Réplique Branche B de Korga')).getByText('RÉPONSE 02')).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(scriptPathStorageKey(SCENE))!)).toEqual([{ choiceIndex: 1 }])

    // Changer de vue puis revenir : même chemin.
    view.unmount()
    const again = renderScript()
    expect(blockIds()).toEqual(['START', 'node-b'])
    again.unmount()

    // Recharger : relu dans le stockage.
    useScriptPathStore.getState().reset()
    renderScript()
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('le texte d’une réponse ne suit pas ; la marge, si', async () => {
    await loadDoc()
    renderScript()
    const opening = block('Réplique Ouverture de Grish')
    fireEvent.click(within(opening).getAllByTestId('script-response-text')[1])
    expect(blockIds()).toEqual(['START', 'node-a'])
    fireEvent.click(within(opening).getAllByTestId('script-response')[1].firstElementChild!)
    expect(blockIds()).toEqual(['START', 'node-b'])
  })

  it('issue ÉCHEC : le bloc suivant est la cible de testFailureNode, document inchangé', async () => {
    await loadDoc()
    renderScript()
    const before = JSON.stringify(useGraphStore.getState().document)
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'ÉCHEC' }))
    expect(blockIds()).toEqual(['START', 'node-f'])
    expect(within(block('Réplique Échec de Grish')).getByText('À VALIDER')).toBeInTheDocument()
    expect(JSON.stringify(useGraphStore.getState().document)).toBe(before)
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
  })

  it('Écrire : réplique vide reliée à la réponse, affichée dans le chemin ; un CTRL+Z la retire', async () => {
    await loadDoc()
    renderScript()
    const undoDepth = useGraphStore.getState().undoStack.length
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))

    const parent = docNodes().find((n) => n.id === 'node-a') as { choices: Array<{ targetNode?: string }> }
    const newId = parent.choices[0].targetNode!
    expect(newId).toMatch(/^manual-/)
    expect(docNodes().find((n) => n.id === newId)).toMatchObject({ speaker: 'Grish', line: '' })
    expect(useGraphStore.getState().undoStack.length).toBe(undoDepth + 1)
    expect(blockIds()).toEqual(['START', 'node-a', newId])
    expect(screen.getByText(/Réplique vide — elle s’écrit dans le graphe/)).toBeInTheDocument()

    act(() => useGraphStore.getState().undo())
    expect(docNodes().some((n) => n.id === newId)).toBe(false)
    expect(blockIds()).toEqual(['START', 'node-a'])
  })

  it('Écrire sous une issue : relie depuis la barre de test (testCriticalSuccessNode)', async () => {
    await loadDoc()
    renderScript()
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'R. CRIT' }))
    expect(screen.getByText('SUITE DE LA RÉPONSE 01 · R. CRIT — À ÉCRIRE')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    const start = docNodes().find((n) => n.id === 'START') as { choices: Array<Record<string, string>> }
    const newId = start.choices[0].testCriticalSuccessNode
    expect(newId).toMatch(/^manual-/)
    expect(start.choices[0].testSuccessNode).toBe('node-a')
    expect(blockIds()).toEqual(['START', newId])
  })

  it('Écrire sous une issue sans barre de test : rien n’est créé', async () => {
    await loadDoc()
    renderScript()
    const selector = within(block('Réplique Ouverture de Grish')).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'R. CRIT' }))
    act(() => useGraphStore.setState({ nodes: useGraphStore.getState().nodes.filter((n) => n.type !== 'testNode') }))
    const before = JSON.stringify(useGraphStore.getState().document)
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    expect(JSON.stringify(useGraphStore.getState().document)).toBe(before)
    expect(blockIds()).toEqual(['START'])
  })

  it('Écrire la suite directe d’une réplique sans réponses : nextNode du parent posé', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.', nextNode: 'node-ghost' }] })
    renderScript()
    expect(screen.getByText('SUITE DE LA RÉPLIQUE — À ÉCRIRE')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Écrire la réplique de Grish…/ }))
    const newId = docNodes().find((n) => n.id === 'START')!.nextNode as string
    expect(newId).toMatch(/^manual-/)
    expect(blockIds()).toEqual(['START', newId])
  })

  it('suivre la réponse déjà suivie ne tronque pas le chemin en dessous', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(screen.getByTestId('script-return')).toBeInTheDocument()
    const opening = block('Réplique Ouverture de Grish')
    fireEvent.click(within(opening).getByRole('button', { name: 'Suivre la réponse 01 · RÉUSSITE' }))
    const selector = within(opening).getByRole('group', { name: 'Issue du test à suivre' })
    fireEvent.click(within(selector).getByRole('button', { name: 'RÉUSSITE' }))
    expect(screen.getByTestId('script-return')).toHaveTextContent('→ Ouverture')
    expect(JSON.parse(window.localStorage.getItem(scriptPathStorageKey(SCENE))!)).toEqual([
      { choiceIndex: 0, outcome: 2 },
      { choiceIndex: 1 },
    ])
  })

  it('renvoi vers une réplique déjà affichée : « → titre », sans redérouler', async () => {
    await loadDoc()
    renderScript()
    fireEvent.click(within(block('Réplique Réussite de Grish')).getByRole('button', { name: 'Suivre la réponse 02' }))
    expect(screen.getByTestId('script-return')).toHaveTextContent('→ Ouverture')
    expect(blockIds()).toEqual(['START', 'node-a'])
    expect(screen.queryByRole('region', { name: 'Suite à écrire' })).toBeNull()
  })

  it('invité : bandeau, « Connexion requise », aucun bouton Écrire', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    await loadDoc()
    renderScript()
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('LECTURE SEULE · MODE INVITÉ')
    expect(within(note).getByRole('link', { name: 'Se connecter pour écrire' })).toHaveAttribute('href', '/login')
    expect(screen.getByText('Connexion requise pour écrire la suite.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Écrire la réplique/ })).toBeNull()
  })

  it('fil : compteurs ; à 1280 px une aside, en dessous « FIL ▾ » ouvre un popover (ÉCHAP ferme, rend le focus)', async () => {
    await loadDoc()
    const view = renderScript('wide')
    const aside = screen.getByRole('complementary', { name: 'Fil de la lecture' })
    expect(within(aside).getByText('FIL — CHEMIN SUIVI')).toBeInTheDocument()
    expect(within(aside).getByText('RÉPONSE 01 SUR 3')).toBeInTheDocument()
    expect(within(aside).getByText('À écrire')).toBeInTheDocument()
    expect(within(aside).getByText('SUITE DE LA RÉPONSE 01')).toBeInTheDocument()
    const counters = within(aside).getAllByRole('definition')
    expect(counters.map((c) => c.textContent)).toEqual(['4', '18', '≈ 1 MIN', '6', '1'])
    expect(screen.queryByRole('button', { name: 'FIL ▾' })).toBeNull()
    view.unmount()

    renderScript('medium')
    expect(screen.queryByRole('complementary', { name: 'Fil de la lecture' })).toBeNull()
    const button = within(screen.getByTestId('tools-slot')).getByRole('button', { name: 'FIL ▾' })
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Fil de la lecture' })
    expect(within(dialog).getByText('RÉPLIQUES')).toBeInTheDocument()
    expect(button).toHaveAttribute('aria-controls', dialog.id)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Fil de la lecture' })).toBeNull()
    expect(button).toHaveFocus()

    // Choisir une ligne du fil ferme aussi le popover et rend le focus.
    fireEvent.click(button)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Fil de la lecture' })).getByText('Réussite'))
    expect(screen.queryByRole('dialog', { name: 'Fil de la lecture' })).toBeNull()
    expect(button).toHaveFocus()
  })

  it('chargement : « CHARGEMENT · n RÉPLIQUES »', () => {
    renderScript('wide', { loaded: false, replyCount: 19 })
    expect(screen.getByRole('status')).toHaveTextContent('CHARGEMENT · 19 RÉPLIQUES')
  })

  it('scène sans réplique : emplacement de la première réplique, qui crée l’ouverture', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [] })
    renderScript()
    const slot = screen.getByRole('region', { name: 'Première réplique à écrire' })
    fireEvent.click(within(slot).getByRole('button', { name: /Écrire la réplique/ }))
    expect(docNodes().map((n) => n.id)).toEqual(['START'])
    expect(blockIds()).toEqual(['START'])

    act(() => useGraphStore.getState().undo())
    expect(docNodes()).toEqual([])
    expect(screen.getByRole('region', { name: 'Première réplique à écrire' })).toBeInTheDocument()
  })

  it('scène sans réplique, fil replié : pas de « FIL ▾ »', async () => {
    await loadDoc({ schemaVersion: '1.1.0', nodes: [] })
    renderScript('medium')
    expect(screen.queryByRole('button', { name: 'FIL ▾' })).toBeNull()
  })
})
