/**
 * Restaurer une version de la scène (story 10.5) : contenu entier, une étape d'annulation, retour
 * identique, origine portée par l'enregistrement, enregistrement en cours attendu. Client API
 * espionné ; store réel.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as documentsAPI from '../api/documents'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { comparableScene, comparableVersion } from '../utils/comparableScene'
import { commitNodeText } from '../store/utils/nodeTextField'
import { restoreSceneVersionInScene } from '../store/utils/restoreSceneVersion'
import { savePendingEdits } from '../store/utils/versionOrigin'
import type { SceneVersionContent } from '../types/sceneVersions'
import { diffSceneVersion } from '../utils/sceneVersionDiff'

const toast = vi.hoisted(() => vi.fn())
vi.mock('../hooks/useNodeRemovalToast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  showUndoToast: toast,
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn().mockResolvedValue(null),
  putLayoutKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

const DOC = 'dette'
const CURRENT = {
  schemaVersion: '1.1.0',
  title: 'La dette',
  dialogueFlags: [{ flagId: 'forge_ouverte', type: 'bool', initialValue: false }],
  nodes: [
    { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'a', text: 'Réparez.', targetNode: 'END' }] },
  ],
}
const VERSION: SceneVersionContent = {
  document: {
    schemaVersion: '1.1.0',
    title: 'La vieille dette',
    nodes: [
      { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonsoir.', choices: [{ choiceId: 'a', text: 'Réparez.', targetNode: 'N1' }] },
      { id: 'N1', title: 'La forge', speaker: 'Grish', line: 'Voilà.' },
    ],
  },
  scene: { npcs: [], pc: null, place: null, brief: 'Brief d’avant', linkedEntries: [] } as never,
  layout: { nodesLR: { START: { x: 40, y: 50 }, N1: { x: 560, y: 50 } } },
}

const state = () => useGraphStore.getState()
const content = () => {
  const { document, scene, positions, intentionalCycles } = comparableScene(state())
  return { document, scene, positions, intentionalCycles, flags: state().dialogueFlagBindings }
}
const puts = () => vi.mocked(documentsAPI.putDocument).mock.calls.map((call) => call[1])

describe('restauration d’une version de la scène', () => {
  beforeEach(async () => {
    toast.mockReset()
    vi.mocked(documentsAPI.getDocument).mockReset().mockResolvedValue({
      document: { ...CURRENT, scene: { npcs: [], pc: null, place: null, brief: 'Brief du jour', linkedEntries: [] } },
      schemaVersion: '1.1.0',
      revision: 3,
    } as never)
    vi.mocked(documentsAPI.getLayout).mockReset().mockResolvedValue({ layout: { nodesLR: { START: { x: 1, y: 2 } } }, revision: 2 })
    let revision = 3
    vi.mocked(documentsAPI.putDocument).mockReset().mockImplementation(async () => ({ revision: ++revision }))
    let layoutRevision = 2
    vi.mocked(documentsAPI.putLayout).mockReset().mockImplementation(async () => ({ revision: ++layoutRevision }))
    state().resetGraph()
    useGraphStore.setState({ pendingVersionOrigins: {} })
    await state().loadDialogueByDocumentId(DOC)
  })

  it('tout revient en une étape ; l’enregistrement qui suit porte « restore », une seule fois', async () => {
    const steps = state().undoStack.length
    expect(await restoreSceneVersionInScene(DOC, VERSION, 'Version de 11:16 restaurée')).toBe(true)

    expect(state().undoStack).toHaveLength(steps + 1)
    expect(toast).toHaveBeenCalledWith('Version de 11:16 restaurée', state().undoStack.at(-1))
    expect(state().document?.title).toBe('La vieille dette')
    expect(state().scene?.brief).toBe('Brief d’avant')
    expect(state().dialogueFlagBindings).toEqual([])
    expect(content().positions).toMatchObject(VERSION.layout!.nodesLR as object)
    expect(diffSceneVersion(comparableVersion(VERSION, state()), comparableScene(state()))).toMatchObject({
      identical: true,
    })

    await state().saveDialogue()
    expect(puts().at(-1)?.versionOrigin).toBe('restore')
    expect(puts().at(-1)?.document).toMatchObject({ title: 'La vieille dette' })
    state().updateNode('N1', { data: { line: 'Voilà, voilà.' } })
    await state().saveDialogue()
    expect(puts().at(-1)?.versionOrigin).toBeUndefined()
  })

  it('annuler rend dialogue, titre, fiche, flags et positions à l’identique, et s’enregistre ; rétablir les reprend', async () => {
    const before = content()
    await restoreSceneVersionInScene(DOC, VERSION, 'x')
    const restored = content()
    await state().saveDialogue()

    state().undo()
    expect(content()).toEqual(before)
    expect(state().hasUnsavedChanges).toBe(true)
    await state().saveDialogue()
    expect(before.scene).toMatchObject({ brief: 'Brief du jour' })
    expect(puts().at(-1)?.document).toEqual({ ...before.document, scene: before.scene })
    expect(vi.mocked(documentsAPI.putLayout).mock.calls.at(-1)?.[1].layout).toMatchObject({ nodesLR: before.positions })

    state().redo()
    expect(content()).toEqual(restored)
    await state().saveDialogue()
    expect(puts().at(-1)?.versionOrigin).toBe('restore')
  })

  it('scène en lecture seule : ni version remise, ni origine à porter', () => {
    useGraphStore.setState({ canEditDocument: false })
    const before = content()
    expect(state().restoreSceneVersion(VERSION)).toBeNull()
    state().markVersionOrigin('lot')
    expect(content()).toEqual(before)
    expect(state().pendingVersionOrigins).toEqual({})
  })

  it('une origine pas encore partie vaut toujours : la suivante ne la remplace pas', () => {
    state().markVersionOrigin('lot')
    state().markVersionOrigin('rename')
    expect(state().pendingVersionOrigins).toEqual({ [DOC]: { origin: 'lot' } })
  })

  it('après une frappe, la restauration est une étape à part ; marques et version d’origine n’en gardent rien', () => {
    const version = structuredClone(VERSION)
    commitNodeText('START', 'line', 'Tapé.')
    useGraphStore.setState({
      highlightedNodeIds: ['START'],
      highlightedCycleNodes: ['START'],
      documentFieldErrors: [{ nodeId: 'START', field: 'line', message: 'x' }] as never,
    })
    useGraphViewStore.getState().setDragPositions({ START: { x: 9, y: 9 } } as never)
    state().restoreSceneVersion(version)
    expect(state()).toMatchObject({ highlightedNodeIds: [], highlightedCycleNodes: [], documentFieldErrors: [] })
    expect(useGraphViewStore.getState().dragPositions).toBeNull()
    commitNodeText('START', 'line', 'Tapé ensuite.')
    expect(version).toEqual(VERSION)
    state().undo()
    state().undo()
    expect(state().nodes[0].data.line).toBe('Tapé.')
  })

  it('annulée avant d’être partie : l’enregistrement ne porte pas « restore »', async () => {
    await restoreSceneVersionInScene(DOC, VERSION, 'x')
    state().undo()
    await state().saveDialogue()
    expect(puts().at(-1)?.versionOrigin).toBeUndefined()
  })

  it('une étape ordinaire annulée après un nouveau titre garde ce titre', () => {
    state().updateNode('START', { data: { line: 'Autre.' } })
    useGraphStore.setState({ document: { ...state().document!, title: 'Titre neuf' } })
    state().undo()
    expect(state().document?.title).toBe('Titre neuf')
  })

  it('l’enregistrement en cours est attendu, et ce qui attendait part avant la restauration', async () => {
    let release: () => void = () => {}
    vi.mocked(documentsAPI.putDocument).mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({ revision: 4 }))),
    )
    state().updateNode('START', { data: { line: 'En vol.' } })
    const saving = state().saveDialogue()
    const restoring = restoreSceneVersionInScene(DOC, VERSION, 'x')
    await Promise.resolve()
    expect(state().nodes.some((node) => node.id === 'N1')).toBe(false)
    release()
    await Promise.all([saving, restoring])
    expect(state().nodes.some((node) => node.id === 'N1')).toBe(true)
    expect(JSON.stringify(puts()[0].document)).toContain('En vol.')
    expect(puts().every((body) => body.versionOrigin === undefined)).toBe(true)
  })

  it('enregistrement impossible ou autre scène ouverte : rien n’est restauré', async () => {
    state().updateNode('START', { data: { line: 'À garder.' } })
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(new Error('hors ligne'))
    await expect(restoreSceneVersionInScene(DOC, VERSION, 'x')).rejects.toBeTruthy()
    expect(state().nodes.some((node) => node.id === 'N1')).toBe(false)
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 9 })
    expect(await restoreSceneVersionInScene('autre', VERSION, 'x')).toBe(false)
    expect(toast).not.toHaveBeenCalled()
  })

  it('lot et renommage : ce qui attend part d’abord, le suivant porte l’origine', async () => {
    state().updateNode('START', { data: { line: 'Tapé avant le lot.' } })
    await savePendingEdits()
    state().markVersionOrigin('lot')
    expect(puts()).toHaveLength(1)
    expect(puts()[0].versionOrigin).toBeUndefined()
    state().updateNode('START', { data: { line: 'Posé par le lot.' } })
    await state().saveDialogue()
    expect(puts()[1].versionOrigin).toBe('lot')
  })

  it('PUT en échec : l’origine attend le suivant', async () => {
    state().markVersionOrigin('rename')
    state().updateNode('START', { data: { line: 'Renommé.' } })
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(new Error('coupure'))
    await state().saveDialogue().catch(() => undefined)
    await state().saveDialogue()
    expect(puts().at(-1)?.versionOrigin).toBe('rename')
  })
})
