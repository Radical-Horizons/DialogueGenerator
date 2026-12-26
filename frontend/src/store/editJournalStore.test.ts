/**
 * Journal d'édition (story 20.17) côté store : chargement, enregistrement différé, 409 (fusion
 * et une seule relance), lecture seule sans PUT, options et provenance remises dans
 * `writeSlotStore`, retouche et restauration (une étape d'undo, rien de retiré).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import { useGraphViewStore } from './graphViewStore'
import {
  EDIT_JOURNAL_SAVE_DELAY_MS,
  beginLineEdit,
  editJournalReplyKey,
  endLineEdit,
  lineEditKeptText,
  lineEditStartText,
  recordLineRetouche,
  restoreLineVersion,
  useDismissedNotes,
  useEditJournalEntry,
  useEditJournalStore,
} from './editJournalStore'
import { EDIT_JOURNAL_RETRY_DELAYS_MS } from './utils/editJournalServer'
import { useReceivedTextsStore } from './receivedTexts'
import { useWriteSlotStore } from './writeSlotStore'
import { generatedKey } from './writeSlot/model'
import { getEditJournal, putEditJournal, putEditJournalKeepalive } from '../api/editJournal'
import { commitNodeText } from './utils/nodeTextField'
import type { EditJournal } from '../types/editJournal'

vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn(),
  putEditJournal: vi.fn(),
  putEditJournalKeepalive: vi.fn().mockResolvedValue({ revision: 2 }),
}))

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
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
  nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' }] }],
}

const getMock = vi.mocked(getEditJournal)
const putMock = vi.mocked(putEditJournal)

async function loadGraph() {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), SCENE)
  })
}

async function loadJournal(journal: EditJournal = { entries: {} }, canWrite = true, revision = 1) {
  getMock.mockResolvedValueOnce({ journal, revision })
  await act(async () => {
    await useEditJournalStore.getState().load(SCENE, { canWrite })
  })
}

const lineOf = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)?.data?.line
const versions = (id = 'START') => useEditJournalStore.getState().entries[id]?.versions ?? []

async function flushTimers() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(EDIT_JOURNAL_SAVE_DELAY_MS + 10)
  })
}

const add = (text: string) =>
  useEditJournalStore.getState().recordVersion(SCENE, 'START', { by: 'auteur', kind: 'retouchee', text })
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const sentTexts = () =>
  putMock.mock.calls.map(([, body]) => body.journal.entries.START?.versions?.map(({ text }) => text) ?? [])
const option = (line: string, callId: string) => ({
  title: '',
  line,
  choices: [],
  instructions: '',
  costUsd: 0,
  durationMs: 0,
  callId,
  received: { line, choices: {} },
})
const variantsOf = (...lines: string[]) => ({
  source: { kind: 'opening' as const, speaker: 'Grish' },
  options: lines.map((line) => option(line, `appel-${line}`)),
  shown: 0,
})
const setOptions = (...lines: string[]) =>
  useEditJournalStore.getState().setReplyState(
    SCENE,
    'START',
    { dialogueId: SCENE, nodeId: 'START', folded: false, ...variantsOf(...lines) },
    null,
  )
const optionLines = () =>
  useEditJournalStore.getState().entries.START?.variants?.options.map(({ line }) => line) ?? []
const conflictWith = (journal: EditJournal, revision: number) => ({ response: { status: 409, data: { journal, revision } } })
/** Le prochain envoi attend sa réponse. */
const holdPut = () => {
  let answer!: (revision: number) => void
  let refuse!: (error: unknown) => void
  putMock.mockReturnValueOnce(
    new Promise((resolve, reject) => ([answer, refuse] = [(revision) => resolve({ revision }), reject])),
  )
  return {
    answer: (revision: number) => act(async () => answer(revision)),
    refuse: (error: unknown) => act(async () => refuse(error)),
  }
}

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  getMock.mockReset()
  putMock.mockReset()
  useEditJournalStore.getState().reset()
  useWriteSlotStore.getState().reset()
  await loadGraph()
})

afterEach(() => {
  useEditJournalStore.getState().reset()
  vi.useRealTimers()
})

describe('chargement et enregistrement', () => {
  it('un journal absent se charge vide, une version part 800 ms après en PUT à sa révision', async () => {
    await loadJournal()
    expect(useEditJournalStore.getState().status).toBe('ready')
    putMock.mockResolvedValue({ revision: 2 })
    useEditJournalStore.getState().recordVersion(SCENE, 'START', { by: 'auteur', kind: 'retouchee', text: 'Salut.' })
    expect(putMock).not.toHaveBeenCalled()
    await flushTimers()
    expect(putMock).toHaveBeenCalledTimes(1)
    const [id, body] = putMock.mock.calls[0]
    expect(id).toBe(SCENE)
    expect(body.revision).toBe(1)
    expect(body.journal.entries.START.versions?.[0].text).toBe('Salut.')
    expect(useEditJournalStore.getState().revision).toBe(2)
  })

  it('lecture seule : le journal se lit, rien ne part au serveur', async () => {
    await loadJournal({ entries: { START: { versions: [{ id: 'v1', at: '2026-12-18T10:00:00Z', by: 'auteur', kind: 'retouchee', text: 'x' }] } } }, false)
    useEditJournalStore.getState().recordVersion(SCENE, 'START', { by: 'auteur', kind: 'retouchee', text: 'Autre.' })
    await flushTimers()
    expect(putMock).not.toHaveBeenCalled()
    expect(versions()).toHaveLength(2)
  })

  it('409 : l’état du serveur est fusionné et le PUT relancé une seule fois', async () => {
    await loadJournal()
    const server: EditJournal = {
      entries: { START: { versions: [{ id: 'other', at: '2000-01-01T09:00:00Z', by: 'auteur', kind: 'retouchee', text: 'Ailleurs.' }] } },
    }
    putMock
      .mockRejectedValueOnce({ response: { status: 409, data: { journal: server, revision: 5 } } })
      .mockRejectedValueOnce({ response: { status: 409, data: { journal: server, revision: 6 } } })
    useEditJournalStore.getState().recordVersion(SCENE, 'START', { by: 'auteur', kind: 'retouchee', text: 'Ici.' })
    await flushTimers()
    expect(putMock).toHaveBeenCalledTimes(2)
    expect(putMock.mock.calls[1][1].revision).toBe(5)
    expect(putMock.mock.calls[1][1].journal.entries.START.versions?.map((v) => v.text)).toEqual(['Ailleurs.', 'Ici.'])
  })

  it('journal illisible : état d’erreur, la relecture le recharge', async () => {
    getMock.mockRejectedValueOnce(new Error('500'))
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    expect(useEditJournalStore.getState().status).toBe('error')
    getMock.mockResolvedValueOnce({ journal: { entries: {} }, revision: 3 })
    await act(async () => {
      await useEditJournalStore.getState().retry()
    })
    expect(useEditJournalStore.getState()).toMatchObject({ status: 'ready', revision: 3 })
  })
})

describe('un envoi à la fois', () => {
  it('chaque modification repousse l’envoi, qui les porte toutes', async () => {
    await loadJournal()
    putMock.mockResolvedValue({ revision: 2 })
    add('Un.')
    await wait(EDIT_JOURNAL_SAVE_DELAY_MS - 100)
    add('Deux.')
    await wait(EDIT_JOURNAL_SAVE_DELAY_MS - 100)
    expect(putMock).not.toHaveBeenCalled()
    await wait(200)
    expect(sentTexts()).toEqual([['Un.', 'Deux.']])
  })

  it('modifié pendant l’envoi : le suivant attend sa réponse et part de sa révision', async () => {
    await loadJournal()
    const { answer } = holdPut()
    add('Un.')
    await flushTimers()
    add('Deux.')
    await flushTimers()
    await act(async () => void useEditJournalStore.getState().flush())
    expect(putMock).toHaveBeenCalledTimes(1)

    putMock.mockResolvedValue({ revision: 3 })
    await answer(2)
    await flushTimers()
    expect(sentTexts()).toEqual([['Un.'], ['Un.', 'Deux.']])
    expect(putMock.mock.calls[1][1].revision).toBe(2)
    await wait(10 * EDIT_JOURNAL_SAVE_DELAY_MS)
    expect(putMock).toHaveBeenCalledTimes(2)
  })

  it('envoi en échec : aucune relance en boucle, la modification suivante emporte tout', async () => {
    await loadJournal()
    const { refuse } = holdPut()
    add('Un.')
    await flushTimers()
    add('Deux.')
    await refuse({ response: { status: 500 } })
    await wait(10 * EDIT_JOURNAL_SAVE_DELAY_MS)
    expect(putMock).toHaveBeenCalledTimes(1)

    putMock.mockResolvedValue({ revision: 2 })
    add('Trois.')
    await flushTimers()
    expect(sentTexts().at(-1)).toEqual(['Un.', 'Deux.', 'Trois.'])
  })

  it('droit d’écrire retiré (403) : plus rien ne part', async () => {
    await loadJournal()
    putMock.mockRejectedValueOnce({ response: { status: 403 } })
    add('Un.')
    await flushTimers()
    expect(useEditJournalStore.getState().canWrite).toBe(false)
    add('Deux.')
    await flushTimers()
    expect(putMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['réussi', { answer: 2 }],
    ['refusé', { refuse: { response: { status: 403 } } }],
  ])('envoi %s après l’ouverture d’une autre scène : son journal n’en sait rien', async (_name, reply) => {
    await loadJournal()
    const { answer, refuse } = holdPut()
    add('Un.')
    await flushTimers()
    putMock.mockResolvedValue({ revision: 2 })
    getMock.mockResolvedValueOnce({ journal: { entries: {} }, revision: 7 })
    await act(() => useEditJournalStore.getState().load('autre', { canWrite: true }))
    if ('answer' in reply) await answer(reply.answer as number)
    else await refuse(reply.refuse)
    expect(useEditJournalStore.getState()).toMatchObject({ dialogueId: 'autre', revision: 7, canWrite: true })
  })

  it('option enregistrée, puis retirée sur un autre appareil : le conflit suivant ne la garde pas', async () => {
    await loadJournal()
    putMock.mockResolvedValueOnce({ revision: 2 })
    setOptions('Bonjour.', 'Salut.')
    await flushTimers()
    putMock
      .mockRejectedValueOnce(conflictWith({ entries: { START: { variants: variantsOf('Bonjour.') } } }, 5))
      .mockResolvedValueOnce({ revision: 6 })
    add('Retouche.')
    await flushTimers()
    expect(optionLines()).toEqual(['Bonjour.'])
  })

  it('options changées pendant l’envoi : elles comptent encore comme les nôtres au conflit', async () => {
    await loadJournal()
    const { answer } = holdPut()
    add('Un.')
    await flushTimers()
    setOptions('Bonjour.')
    await answer(2)
    putMock.mockRejectedValueOnce(conflictWith({ entries: {} }, 5)).mockResolvedValueOnce({ revision: 6 })
    await flushTimers()
    expect(optionLines()).toEqual(['Bonjour.'])
  })

  it('option enregistrée puis retirée ici : le conflit suivant ne la ramène pas', async () => {
    await loadJournal()
    putMock.mockResolvedValueOnce({ revision: 2 })
    setOptions('Bonjour.', 'Salut.')
    await flushTimers()
    setOptions('Bonjour.')
    putMock
      .mockRejectedValueOnce(conflictWith({ entries: { START: { variants: variantsOf('Bonjour.', 'Salut.') } } }, 5))
      .mockResolvedValueOnce({ revision: 6 })
    await flushTimers()
    expect(optionLines()).toEqual(['Bonjour.'])
  })
})

describe('options et provenance', () => {
  it('la clé du journal est celle de writeSlotStore', () => {
    expect(editJournalReplyKey(SCENE, 'START')).toBe(generatedKey(SCENE, 'START'))
  })

  it('au chargement, options et teinte reviennent dans writeSlotStore', async () => {
    const option = { title: '', line: 'Bonjour.', choices: [], instructions: '', costUsd: 0.01, durationMs: 900, callId: 'c1', received: { line: 'Bonjour.', choices: {} } }
    await loadJournal({
      entries: {
        START: {
          variants: { source: { kind: 'opening', speaker: 'Grish' }, options: [option, { ...option, line: 'Salut.' }], shown: 0 },
          provenance: { line: 'Bonjour.', choices: {}, durationMs: 900, costUsd: 0.01 },
        },
      },
    })
    const key = generatedKey(SCENE, 'START')
    expect(useWriteSlotStore.getState().replies[key]?.options).toHaveLength(2)
    expect(useWriteSlotStore.getState().generated[key]?.line).toBe('Bonjour.')
  })

  it('les options tenues par writeSlotStore sont recopiées au journal', async () => {
    await loadJournal()
    const key = generatedKey(SCENE, 'START')
    act(() => {
      useWriteSlotStore.setState({ generated: { [key]: { line: 'Bonjour.', choices: {}, durationMs: 1, costUsd: 0 } } })
    })
    expect(useEditJournalStore.getState().entries.START?.provenance?.line).toBe('Bonjour.')
  })
})

describe('retouche et restauration', () => {
  it('une retouche devient une version « Retouchée », précédée du texte d’origine', async () => {
    await loadJournal()
    act(() => commitNodeText('START', 'line', 'Bonjour, voyageuse.'))
    recordLineRetouche('START', 'Bonjour.')
    expect(versions().map((v) => [v.kind, v.text])).toEqual([
      ['originale', 'Bonjour.'],
      ['retouchee', 'Bonjour, voyageuse.'],
    ])
    recordLineRetouche('START', 'Bonjour, voyageuse.')
    expect(versions()).toHaveLength(2)
  })

  it('champ refermé après un changement de dialogue : aucune version, ni ici ni là-bas', async () => {
    await loadJournal()
    beginLineEdit('START')
    act(() => commitNodeText('START', 'line', 'Tapé dans la forge.'))
    await act(async () => {
      const elsewhere = { ...DOC, nodes: [{ ...DOC.nodes[0], line: 'Dit dans l’autre scène.' }] }
      await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(elsewhere), 'autre-scene')
    })
    expect(lineEditStartText('START')).toBeNull()
    getMock.mockResolvedValueOnce({ journal: { entries: {} }, revision: 1 })
    await act(async () => {
      await useEditJournalStore.getState().load('autre-scene', { canWrite: true })
    })
    endLineEdit('START')
    expect(useEditJournalStore.getState().dialogueId).toBe('autre-scene')
    expect(versions()).toHaveLength(0)
  })

  it('restaurer = une étape d’undo et une version « Restaurée », aucune retirée', async () => {
    await loadJournal()
    act(() => commitNodeText('START', 'line', 'Version deux.'))
    recordLineRetouche('START', 'Bonjour.')
    const source = versions()[0]
    useGraphStore.getState().endFieldEditBurst()
    const undoBefore = useGraphStore.getState().undoStack.length
    act(() => {
      expect(restoreLineVersion('START', source)).toBe(true)
    })
    expect(lineOf('START')).toBe('Bonjour.')
    expect(useGraphStore.getState().undoStack.length).toBe(undoBefore + 1)
    expect(versions().map((v) => v.kind)).toEqual(['originale', 'retouchee', 'restauree'])
    expect(versions()[2].restoredFrom).toBe(source.at)
    act(() => useGraphStore.getState().undo())
    expect(lineOf('START')).toBe('Version deux.')
    expect(versions()).toHaveLength(3)
  })

  it('frappe, restauration, frappe : trois étapes d’undo, chacune défaite seule', async () => {
    await loadJournal()
    act(() => commitNodeText('START', 'line', 'Tapé.'))
    act(() => void restoreLineVersion('START', { text: 'Version deux.', at: '2026-12-18T10:00:00Z' }))
    act(() => commitNodeText('START', 'line', 'Version deux, reprise.'))
    act(() => useGraphStore.getState().undo())
    expect(lineOf('START')).toBe('Version deux.')
    act(() => useGraphStore.getState().undo())
    expect(lineOf('START')).toBe('Tapé.')
  })

  it('réplique vide : aucun texte d’origine à garder, et y restaurer la dernière version en ajoute une', async () => {
    await loadJournal()
    const { recordVersion } = useEditJournalStore.getState()
    recordVersion(SCENE, 'START', { by: 'auteur', kind: 'retouchee', text: 'Un.' }, { before: ' ' })
    recordVersion(SCENE, 'START', { by: 'auteur', kind: 'restauree', text: 'Un.' }, { before: '', restore: true })
    expect(versions().map(({ kind }) => kind)).toEqual(['retouchee', 'restauree'])
  })

  it('après un undo, restaurer la dernière version garde le texte courant et ajoute « Restaurée »', async () => {
    await loadJournal()
    act(() => commitNodeText('START', 'line', 'Version deux.'))
    recordLineRetouche('START', 'Bonjour.')
    useGraphStore.getState().endFieldEditBurst()
    act(() => useGraphStore.getState().undo())
    expect(lineOf('START')).toBe('Bonjour.')
    act(() => commitNodeText('START', 'line', 'Version trois, jamais consignée.'))
    const last = versions()[1]
    act(() => {
      expect(restoreLineVersion('START', last)).toBe(true)
    })
    expect(lineOf('START')).toBe('Version deux.')
    expect(versions().map((v) => [v.kind, v.text])).toEqual([
      ['originale', 'Bonjour.'],
      ['retouchee', 'Version deux.'],
      ['retouchee', 'Version trois, jamais consignée.'],
      ['restauree', 'Version deux.'],
    ])
  })
})

describe('page quittée', () => {
  it('le journal ne part en keepalive que si le document n’a rien à enregistrer', async () => {
    const keepaliveMock = vi.mocked(putEditJournalKeepalive)
    await loadJournal()
    act(() => commitNodeText('START', 'line', 'Bonjour, voyageuse.'))
    recordLineRetouche('START', 'Bonjour.')
    keepaliveMock.mockClear()

    useGraphStore.setState({ hasUnsavedChanges: true })
    window.dispatchEvent(new Event('pagehide'))
    expect(keepaliveMock).not.toHaveBeenCalled()

    useGraphStore.setState({ hasUnsavedChanges: false })
    window.dispatchEvent(new Event('pagehide'))
    expect(keepaliveMock).toHaveBeenCalledTimes(1)
    expect(keepaliveMock.mock.calls[0][0]).toBe(SCENE)
  })
})

describe('journal en échec (story 20.29)', () => {
  const retouche = { by: 'auteur' as const, kind: 'retouchee' as const, text: 'Tapé pendant la panne.' }
  const failLoad = async () => {
    getMock.mockRejectedValueOnce(new Error('500'))
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
  }

  it('relu seul, avec un délai qui grandit', async () => {
    await failLoad()
    getMock.mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce({ journal: { entries: {} }, revision: 4 })
    await act(async () => vi.advanceTimersByTimeAsync(EDIT_JOURNAL_RETRY_DELAYS_MS[0] + 10))
    expect(getMock).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTimeAsync(EDIT_JOURNAL_RETRY_DELAYS_MS[0] + 10))
    expect(getMock).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTimeAsync(EDIT_JOURNAL_RETRY_DELAYS_MS[1]))
    expect(useEditJournalStore.getState()).toMatchObject({ status: 'ready', revision: 4 })
  })

  it('relu à la main puis encore en panne : une seule relecture attend, au délai suivant', async () => {
    await failLoad()
    getMock.mockRejectedValue(new Error('500'))
    await act(() => useEditJournalStore.getState().retry())
    expect(getMock).toHaveBeenCalledTimes(2)
    await act(async () => void (await vi.advanceTimersByTimeAsync(EDIT_JOURNAL_RETRY_DELAYS_MS[1] - 100)))
    expect(getMock).toHaveBeenCalledTimes(2)
    await act(async () => void (await vi.advanceTimersByTimeAsync(200)))
    expect(getMock).toHaveBeenCalledTimes(3)
  })

  it('scène quittée journal non lu, puis rouverte : versions gardées et fusionnées', async () => {
    await failLoad()
    useEditJournalStore.getState().recordVersion(SCENE, 'START', retouche)
    getMock.mockRejectedValue(new Error('500'))
    await act(async () => {
      await useEditJournalStore.getState().load('autre', { canWrite: true })
    })
    getMock.mockReset()
    getMock.mockResolvedValue({
      journal: { entries: { START: { versions: [{ id: 'v0', at: '2020-01-01T00:00:00Z', by: 'auteur', kind: 'retouchee', text: 'Du serveur.' }] } } },
      revision: 7,
    })
    putMock.mockResolvedValue({ revision: 8 })
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    expect(versions().map((v) => v.text)).toEqual(['Du serveur.', 'Tapé pendant la panne.'])
    await flushTimers()
    expect(putMock.mock.calls.at(-1)?.[1].journal.entries.START.versions).toHaveLength(2)
  })

  it('scène quittée journal non lu, serveur revenu : enregistré sans rouvrir la scène', async () => {
    await failLoad()
    useEditJournalStore.getState().recordVersion(SCENE, 'START', retouche)
    getMock.mockResolvedValue({ journal: { entries: {} }, revision: 7 })
    putMock.mockResolvedValue({ revision: 8 })
    await act(async () => {
      await useEditJournalStore.getState().load('autre', { canWrite: true })
    })
    await flushTimers()
    const call = putMock.mock.calls.find(([id]) => id === SCENE)
    expect(call?.[1].revision).toBe(7)
    expect(call?.[1].journal.entries.START.versions?.at(-1)?.text).toBe('Tapé pendant la panne.')
  })

  it('scène quittée, 409 puis panne : la séance est gardée et finit par s’enregistrer', async () => {
    await loadJournal()
    useEditJournalStore.getState().recordVersion(SCENE, 'START', retouche)
    putMock
      .mockRejectedValueOnce({ response: { status: 409, data: { journal: { entries: {} }, revision: 5 } } })
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValue({ revision: 7 })
    getMock.mockResolvedValue({ journal: { entries: {} }, revision: 6 })
    await act(async () => {
      await useEditJournalStore.getState().load('autre', { canWrite: true })
    })
    await flushTimers()
    const call = putMock.mock.calls.filter(([id]) => id === SCENE).at(-1)
    expect(call?.[1].revision).toBe(6)
    expect(call?.[1].journal.entries.START.versions?.at(-1)?.text).toBe('Tapé pendant la panne.')
  })
})

describe('ouvrir et quitter une scène', () => {
  const openJournal = (dialogueId: string, canWrite = true) =>
    act(() => useEditJournalStore.getState().load(dialogueId, { canWrite }))
  const served = (revision: number, entries: EditJournal['entries'] = {}) => ({ journal: { entries }, revision })
  const failing = (status?: number) => (status ? { response: { status } } : new Error('panne'))
  /** La prochaine lecture attend sa réponse. */
  const holdGet = () => {
    let answer!: (value: ReturnType<typeof served>) => void
    let refuse!: (error: unknown) => void
    getMock.mockReturnValueOnce(new Promise((resolve, reject) => ([answer, refuse] = [resolve, reject])))
    return { answer, refuse }
  }

  it('scène déjà ouverte : rien n’est relu, et ce qu’un échec avait laissé repart', async () => {
    await loadJournal()
    putMock.mockRejectedValueOnce(failing(500)).mockResolvedValueOnce({ revision: 2 })
    add('Un.')
    await flushTimers()
    await openJournal(SCENE)
    await flushTimers()
    expect(getMock).toHaveBeenCalledTimes(1)
    expect(sentTexts()).toEqual([['Un.'], ['Un.']])
  })

  it.each([
    ['réussie', (get: ReturnType<typeof holdGet>) => get.answer(served(3))],
    ['en échec', (get: ReturnType<typeof holdGet>) => get.refuse(failing())],
  ])('lecture %s après l’ouverture d’une autre scène : elle n’y change rien', async (_name, settle) => {
    const first = holdGet()
    const loading = useEditJournalStore.getState().load(SCENE, { canWrite: true })
    getMock.mockResolvedValueOnce(served(7))
    await openJournal('autre')
    settle(first)
    await act(() => loading)
    expect(useEditJournalStore.getState()).toMatchObject({ dialogueId: 'autre', status: 'ready', revision: 7 })
  })

  it('remise à zéro pendant la lecture : la réponse ne rouvre rien', async () => {
    const first = holdGet()
    const loading = useEditJournalStore.getState().load(SCENE, { canWrite: true })
    useEditJournalStore.getState().reset()
    first.answer(served(3))
    await act(() => loading)
    expect(useEditJournalStore.getState()).toMatchObject({ dialogueId: null, status: 'idle' })
  })

  it('refus durable (404) : aucune relecture automatique', async () => {
    getMock.mockRejectedValue(failing(404))
    await openJournal(SCENE)
    await wait(2 * EDIT_JOURNAL_RETRY_DELAYS_MS[3])
    expect(getMock).toHaveBeenCalledTimes(1)
  })

  it('autre scène en panne à son tour : ses relectures repartent du délai court', async () => {
    getMock.mockRejectedValue(failing())
    await openJournal(SCENE)
    await wait(EDIT_JOURNAL_RETRY_DELAYS_MS[0] + 10)
    await openJournal('autre')
    getMock.mockClear()
    await wait(EDIT_JOURNAL_RETRY_DELAYS_MS[0] + 10)
    expect(getMock.mock.calls).toEqual([['autre']])
  })

  it('options changées pendant la panne, scène quittée puis rouverte : elles s’ajoutent à celles du serveur', async () => {
    getMock.mockRejectedValue(failing())
    await openJournal(SCENE)
    setOptions('Bonjour.')
    await openJournal('autre')
    getMock.mockReset().mockResolvedValueOnce(served(5, { START: { variants: variantsOf('Salut.') } }))
    putMock.mockResolvedValue({ revision: 6 })
    await openJournal(SCENE)
    expect(optionLines()).toEqual(['Bonjour.', 'Salut.'])
  })

  it('options changées dans la scène quittée : même réplique, autre scène, elles n’y comptent pas comme les nôtres', async () => {
    await loadJournal()
    setOptions('Bonjour.')
    putMock.mockResolvedValueOnce({ revision: 2 })
    getMock.mockResolvedValueOnce(served(1, { START: { variants: variantsOf('Un.', 'Deux.') } }))
    await openJournal('autre')
    putMock
      .mockRejectedValueOnce(conflictWith({ entries: { START: { variants: variantsOf('Un.') } } }, 5))
      .mockResolvedValueOnce({ revision: 6 })
    useEditJournalStore.getState().recordVersion('autre', 'START', { by: 'auteur', kind: 'retouchee', text: 'Là.' })
    await flushTimers()
    expect(optionLines()).toEqual(['Un.'])
  })

  it('geste d’une autre scène que celle du journal : rien ne s’y écrit', async () => {
    await loadJournal()
    useEditJournalStore.getState().recordVersion('autre', 'START', { by: 'auteur', kind: 'retouchee', text: 'Là.' })
    expect(useEditJournalStore.getState().entries).toEqual({})
  })

  it('texte ou options déjà consignés : rien ne repart', async () => {
    await loadJournal()
    putMock.mockResolvedValue({ revision: 2 })
    add('Un.')
    setOptions('Bonjour.')
    await flushTimers()
    add('Un.')
    setOptions('Bonjour.')
    await flushTimers()
    expect(putMock).toHaveBeenCalledTimes(1)
  })

  it('options et provenance retirées ici : le journal ne les garde pas', async () => {
    await loadJournal()
    setOptions('Bonjour.')
    useEditJournalStore.getState().setReplyState(SCENE, 'START', null, { line: 'Bonjour.', choices: {}, durationMs: 1, costUsd: 0 })
    expect(useEditJournalStore.getState().entries.START).toMatchObject({ provenance: { line: 'Bonjour.' } })
    expect(useEditJournalStore.getState().entries.START).not.toHaveProperty('variants')
    useEditJournalStore.getState().setReplyState(SCENE, 'START', null, null)
    expect(useEditJournalStore.getState().entries.START).toEqual({})
  })
})

describe('options de la séance et du journal, à la lecture', () => {
  const KEY = generatedKey(SCENE, 'START')
  const inSession = (...lines: string[]) => ({
    [KEY]: { dialogueId: SCENE, nodeId: 'START', folded: true, ...variantsOf(...lines) },
  })
  const replyLines = () => useWriteSlotStore.getState().replies[KEY]?.options.map(({ line }) => line)

  it('celles de la séance entrent au journal et la réplique reste repliée', async () => {
    useWriteSlotStore.setState({ replies: inSession('Bonjour.') })
    await loadJournal({ entries: { START: { variants: variantsOf('Salut.') } } })
    expect(optionLines()).toEqual(['Bonjour.', 'Salut.'])
    expect(replyLines()).toEqual(['Bonjour.', 'Salut.'])
    expect(useWriteSlotStore.getState().replies[KEY].folded).toBe(true)
  })

  it('journal vide : il reçoit les options de la séance', async () => {
    useWriteSlotStore.setState({ replies: inSession('Bonjour.') })
    await loadJournal()
    putMock.mockResolvedValue({ revision: 2 })
    await flushTimers()
    expect(putMock.mock.calls[0][1].journal.entries.START.variants?.options).toHaveLength(1)
  })

  it('plus de quatre à elles deux : celle qui n’a plus de place va aux textes sans place', async () => {
    useReceivedTextsStore.setState({ texts: [] })
    useWriteSlotStore.setState({ replies: inSession('Bonjour.', 'Deux.', 'Trois.', 'Quatre.') })
    await loadJournal({ entries: { START: { variants: variantsOf('Salut.') } } })
    expect(replyLines()).toEqual(['Bonjour.', 'Deux.', 'Trois.', 'Quatre.'])
    expect(useReceivedTextsStore.getState().texts.map(({ line }) => line)).toEqual(['Salut.'])
  })

  it('provenance : celle de la séance reste, le journal rend le coût qu’elle n’a pas', async () => {
    const held = { line: 'Bonjour.', choices: {}, durationMs: 1, costUsd: null }
    useWriteSlotStore.setState({ generated: { [KEY]: held } } as never)
    await loadJournal({ entries: { START: { provenance: { line: 'Avant.', choices: {}, durationMs: 9, costUsd: 0.02 } } } })
    expect(useWriteSlotStore.getState().generated[KEY]).toEqual({ ...held, costUsd: 0.02 })
  })

  it('lecture seule : la scène se montre telle quelle, son texte ne devient pas une option', async () => {
    await loadJournal({ entries: { START: { variants: variantsOf('Salut.') } } }, false)
    expect(replyLines()).toEqual(['Salut.'])
  })

  it('réplique absente du graphe, ou autre scène ouverte : ses options restent au journal', async () => {
    await loadJournal({ entries: { PARTIE: { variants: variantsOf('Salut.') } } })
    getMock.mockResolvedValueOnce({ journal: { entries: { START: { variants: variantsOf('Salut.') } } }, revision: 1 })
    await act(() => useEditJournalStore.getState().load('autre', { canWrite: true }))
    expect(useWriteSlotStore.getState().replies).toEqual({})
  })
})

describe('option affichée : elle porte le texte de l’auteur', () => {
  const KEY = generatedKey(SCENE, 'START')
  const shown = () => useWriteSlotStore.getState().replies[KEY].options[0]
  const openWithOption = async (fields: Record<string, unknown> = {}) => {
    const { options, ...reply } = variantsOf('Bonjour.')
    const held = { dialogueId: SCENE, nodeId: 'START', folded: false, ...reply, options: [{ ...options[0], ...fields }] }
    useWriteSlotStore.setState({ replies: { [KEY]: held } })
    await loadJournal()
  }
  const documentSaved = () => act(() => useGraphViewStore.getState().notifyDocumentSaved({ documentId: SCENE, revision: 2 }))

  it('retouchée ici, elle n’est plus un texte pris à l’autre appareil', async () => {
    await openWithOption({ elsewhere: true })
    act(() => commitNodeText('START', 'line', 'Bonjour, voyageuse.'))
    act(() => recordLineRetouche('START', 'Bonjour.'))
    expect(shown().line).toBe('Bonjour, voyageuse.')
    expect(shown().elsewhere).toBeUndefined()
  })

  it('version restaurée : l’option la porte', async () => {
    await openWithOption()
    act(() => void restoreLineVersion('START', { text: 'Version deux.', at: '' }))
    expect(shown().line).toBe('Version deux.')
  })

  it('document enregistré champ ouvert : elle suit la frappe, et le champ sait ce qu’elle porte', async () => {
    await openWithOption()
    beginLineEdit('START')
    expect(lineEditKeptText('START')).toBe('Bonjour.')
    act(() => commitNodeText('START', 'line', 'Bonj'))
    documentSaved()
    expect(shown().line).toBe('Bonj')
    expect([lineEditStartText('START'), lineEditKeptText('START')]).toEqual(['Bonjour.', 'Bonj'])
    endLineEdit('START')
    expect(lineEditKeptText('START')).toBeNull()
  })

  it('document enregistré avant la lecture du journal : l’option attend d’être remise en face de son texte', async () => {
    await openWithOption()
    useEditJournalStore.setState({ status: 'loading' })
    act(() => commitNodeText('START', 'line', 'Tapé.'))
    documentSaved()
    expect(shown().line).toBe('Bonjour.')
  })
})

describe('journal d’une autre scène que celle ouverte', () => {
  it('ni version ni note écartée ne s’affiche', async () => {
    const dismissed = [{ rule: 'ton', nodeId: 'START', field: 'line', choiceId: null, span: null }]
    const entries = { START: { dismissed } } as unknown as EditJournal['entries']
    const entry = renderHook(() => useEditJournalEntry('START'))
    const notes = renderHook(() => useDismissedNotes())
    await loadJournal({ entries })
    expect(entry.result.current?.dismissed).toEqual(dismissed)
    expect(notes.result.current).toEqual(dismissed)

    getMock.mockResolvedValueOnce({ journal: { entries }, revision: 1 })
    await act(() => useEditJournalStore.getState().load('autre', { canWrite: true }))
    expect(entry.result.current).toBeUndefined()
    expect(notes.result.current).toEqual([])
  })
})

describe('onglet masqué ou page quittée', () => {
  it('onglet masqué : ce qui attend part tout de suite', async () => {
    await loadJournal()
    putMock.mockResolvedValue({ revision: 2 })
    add('Un.')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    visibility.mockRestore()
    expect(putMock).toHaveBeenCalledTimes(1)
    await flushTimers()
  })

  it('page quittée : rien à envoyer, rien ne part ; keepalive refusé, l’envoi ordinaire prend la suite', async () => {
    const keepaliveMock = vi.mocked(putEditJournalKeepalive)
    keepaliveMock.mockClear()
    useGraphStore.setState({ hasUnsavedChanges: false })
    await loadJournal()
    window.dispatchEvent(new Event('pagehide'))
    expect(keepaliveMock).not.toHaveBeenCalled()

    add('Un.')
    keepaliveMock.mockResolvedValueOnce(null as never)
    putMock.mockResolvedValue({ revision: 2 })
    await act(async () => void window.dispatchEvent(new Event('pagehide')))
    expect(keepaliveMock).toHaveBeenCalledTimes(1)
    expect(sentTexts()).toEqual([['Un.']])
  })
})
