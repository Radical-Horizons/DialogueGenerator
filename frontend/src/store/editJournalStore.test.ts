/**
 * Journal d'édition (story 20.17) côté store : chargement, enregistrement différé, 409 (fusion
 * et une seule relance), lecture seule sans PUT, options et provenance remises dans
 * `writeSlotStore`, retouche et restauration (une étape d'undo, rien de retiré).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import {
  EDIT_JOURNAL_SAVE_DELAY_MS,
  beginLineEdit,
  editJournalReplyKey,
  endLineEdit,
  recordLineRetouche,
  restoreLineVersion,
  useEditJournalStore,
} from './editJournalStore'
import { EDIT_JOURNAL_RETRY_DELAYS_MS } from './utils/editJournalServer'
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
      await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), 'autre-scene')
    })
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
