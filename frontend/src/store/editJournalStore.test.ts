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
  editJournalReplyKey,
  recordLineRetouche,
  restoreLineVersion,
  useEditJournalStore,
} from './editJournalStore'
import { generatedKey, useWriteSlotStore } from './writeSlotStore'
import { getEditJournal, putEditJournal } from '../api/editJournal'
import { commitNodeText } from '../components/scene/nodeTextField'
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
})
