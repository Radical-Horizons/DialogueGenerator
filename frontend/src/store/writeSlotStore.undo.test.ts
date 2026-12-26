/**
 * Annuler et rétablir avec des options sur place : changer d'option n'est pas une étape, chaque étape
 * rend donc l'option qui était affichée. Renommage d'une mécanique et version restaurée compris.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import { useWriteSlotStore } from './writeSlotStore'
import { generatedKey, type WriteSlotTarget } from './writeSlot/model'
import { createGenerateNodeJob } from '../api/graphGenerationJobs'
import { commitNodeText } from './utils/nodeTextField'
import { renameMechanicInStore } from './utils/renameMechanic'
import { restoreSceneVersionInScene } from './utils/restoreSceneVersion'
import { FakeEventSource, lastStream } from '../testFixtures/generationJobs'
import type { SceneVersionContent } from '../types/sceneVersions'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
}))
vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

const SCENE = 'forge'
const DOC = {
  schemaVersion: '1.1.0',
  dialogueFlags: [{ flagId: 'DETTE', type: 'bool', initialValue: false }],
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' }],
    },
  ],
}
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }
const GK = generatedKey(SCENE, 'gen-1')

const graph = () => useGraphStore.getState()
const slots = () => useWriteSlotStore.getState()
const reply = () => slots().replies[GK]
const node = (id: string) => graph().nodes.find((n) => n.id === id)
const lineOf = (id: string) => node(id)?.data?.line
const undo = () => act(() => graph().undo())
const redo = () => act(() => graph().redo())
const show = (index: number) => act(() => slots().showOption('gen-1', index))
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

/** Une retouche qui forme sa propre étape d'annulation. */
function retouch(line: string) {
  act(() => {
    graph().endFieldEditBurst()
    commitNodeText('gen-1', 'line', line)
    graph().endFieldEditBurst()
  })
}

const effects = (flagId: string) => [{ kind: 'set_bool', flagId, value: true }]

async function receive(line: string, flagId = 'AUTRE') {
  await act(async () => {
    lastStream().emit({
      type: 'complete',
      result: {
        node: {
          id: 'gen-1',
          speaker: 'Grish',
          line,
          choices: [{ choiceId: 'g0', text: `Réponse à « ${line} »`, choiceEffects: effects(flagId) }],
        },
        suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 0, connection_type: 'choice' }],
        parent_node_id: 'START',
      },
      cost_usd: 0.02,
      call_id: `call-${line}`,
    })
  })
  await flush()
}

async function firstReply(line = 'Un.', flagId?: string) {
  await act(async () => void (await slots().generate(TARGET)))
  await receive(line, flagId)
}

async function variant(line: string, flagId?: string) {
  await act(async () => void (await slots().variant('gen-1')))
  await receive(line, flagId)
}

/** Flag posé par la réponse de l'option `index`, telle que ses options la gardent. */
const flagOf = (index: number) =>
  (reply().options[index].choices[0] as { choiceEffects: ReturnType<typeof effects> }).choiceEffects[0].flagId
const shownFlag = () =>
  (node('gen-1')?.data?.choices as { choiceEffects: ReturnType<typeof effects> }[])[0].choiceEffects[0].flagId

beforeEach(async () => {
  FakeEventSource.instances = []
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('EventSource', FakeEventSource)
  let job = 0
  vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
    job += 1
    return { job_id: `job-${job}`, stream_url: `/jobs/job-${job}/stream`, status: 'running' }
  })
  slots().reset()
  graph().resetGraph()
  await act(async () => {
    await graph().loadDialogueFromRawJson(JSON.stringify(DOC), SCENE)
  })
})

afterEach(() => {
  slots().reset()
  vi.unstubAllGlobals()
})

describe('CTRL+Z et CTRL+Y après un changement d’option', () => {
  it('deux options au même texte : l’étape rend la sienne, pas la première qui lui ressemble', async () => {
    await firstReply('Un.')
    await variant('Deux.')
    await variant('Deux.')
    retouch('Deux, retouché.')
    show(0)

    undo()
    expect(lineOf('gen-1')).toBe('Deux.')
    expect(reply().shown).toBe(2)
    redo()
    expect(lineOf('gen-1')).toBe('Un.')
    expect(reply().shown).toBe(0)
  })

  it('la teinte et le coût suivent l’option rendue', async () => {
    await firstReply('Un.')
    await variant('Deux.')
    retouch('Deux, retouché.')
    show(0)
    expect(slots().generated[GK].line).toBe('Un.')
    undo()
    expect(slots().generated[GK].line).toBe('Deux.')
  })

  it('au-delà de 50 étapes : celles qui restent rendent chacune leur option', async () => {
    await firstReply('Un.')
    await variant('Deux.')
    show(0)
    for (let step = 1; step <= 30; step += 1) retouch(`Un ${step}`)
    show(1)
    for (let step = 1; step <= 30; step += 1) retouch(`Deux ${step}`)
    expect(graph().undoStack).toHaveLength(50)

    for (let step = 29; step >= 1; step -= 1) {
      undo()
      expect([lineOf('gen-1'), reply().shown]).toEqual([`Deux ${step}`, 1])
    }
    undo()
    expect([lineOf('gen-1'), reply().shown]).toEqual(['Deux.', 1])
    for (let step = 29; step >= 10; step -= 1) {
      undo()
      expect([lineOf('gen-1'), reply().shown]).toEqual([`Un ${step}`, 0])
    }
    expect(graph().canUndo()).toBe(false)
  })

  it('option retirée depuis : l’option affichée se recale sur le texte de la réplique', async () => {
    await firstReply('Un.')
    await variant('Deux.')
    retouch('Deux, retouché.')
    await act(async () => void (await slots().rejectOption('gen-1')))
    expect(reply().options.map((o) => o.line)).toEqual(['Un.'])
    undo()
    expect(lineOf('gen-1')).toBe('Deux.')
    expect(reply().shown).toBe(0)
  })
})

describe('renommage d’une mécanique', () => {
  const rename = () => act(() => void renameMechanicInStore(useGraphStore.getState, 'flag', 'DETTE', 'CADRAN'))

  it('CTRL+Z, CTRL+Y, CTRL+Z : option affichée, options masquées et déclaration suivent ensemble', async () => {
    await firstReply('Un.', 'DETTE')
    await variant('Deux.', 'DETTE')
    rename()
    expect([flagOf(0), shownFlag()]).toEqual(['CADRAN', 'CADRAN'])
    show(0)

    undo()
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Deux.')
    expect([flagOf(0), shownFlag()]).toEqual(['DETTE', 'DETTE'])
    expect(graph().dialogueFlagBindings.map((flag) => flag.flagId)).toEqual(['DETTE'])
    redo()
    expect(reply().shown).toBe(0)
    expect([flagOf(0), flagOf(1), shownFlag()]).toEqual(['CADRAN', 'CADRAN', 'CADRAN'])
    undo()
    expect([flagOf(0), flagOf(1), shownFlag()]).toEqual(['DETTE', 'DETTE', 'DETTE'])
  })

  it('option réécrite depuis le renommage : CTRL+Z ne touche pas à ses réponses', async () => {
    await firstReply('Un.', 'DETTE')
    await variant('Deux.', 'DETTE')
    show(0)
    rename()
    show(1)
    await act(async () => void (await slots().retryOption('gen-1')))
    await receive('Trois.', 'CADRAN')
    undo()
    expect([reply().shown, lineOf('gen-1')]).toEqual([0, 'Un.'])
    expect(reply().options[1].line).toBe('Trois.')
    expect([shownFlag(), flagOf(1)]).toEqual(['DETTE', 'CADRAN'])
  })
})

describe('version restaurée', () => {
  it('l’option affichée suit le texte rendu ; CTRL+Z puis CTRL+Y aussi', async () => {
    await firstReply('Un.')
    const version = {
      document: JSON.parse(JSON.stringify(graph().document)),
      scene: null,
      layout: JSON.parse(JSON.stringify(graph().layout)),
    } as unknown as SceneVersionContent
    await variant('Deux.')
    const saveDialogue = graph().saveDialogue
    useGraphStore.setState({ saveDialogue: vi.fn(async () => ({}) as never), hasUnsavedChanges: false })
    try {
      let restored = false
      await act(async () => {
        restored = await restoreSceneVersionInScene(SCENE, version, 'Version restaurée')
      })
      expect(restored).toBe(true)
      expect([lineOf('gen-1'), reply().shown]).toEqual(['Un.', 0])
      undo()
      expect([lineOf('gen-1'), reply().shown]).toEqual(['Deux.', 1])
      redo()
      expect([lineOf('gen-1'), reply().shown]).toEqual(['Un.', 0])
    } finally {
      useGraphStore.setState({ saveDialogue })
    }
  })
})
