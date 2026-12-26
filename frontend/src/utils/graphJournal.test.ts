/**
 * Journal IndexedDB (ADR-006, story 20.28) sur une vraie implémentation d'IndexedDB.
 */
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  acknowledgeJournal,
  discardJournal,
  readJournalEntry,
  resetGraphJournalForTests,
  useJournalAvailability,
  writeJournalEntry,
  type JournalEntry,
} from './graphJournal'
import { UNITY_SCHEMA_VERSION } from './unitySchemaVersion'

function entry(seq: number, line = 'Bonjour'): JournalEntry {
  return {
    documentId: 'doc',
    seq,
    baseRevision: 3,
    savedAt: 1_700_000_000_000,
    document: { schemaVersion: UNITY_SCHEMA_VERSION, nodes: [{ id: 'START', speaker: 'PNJ', line }] },
    scene: null,
    layout: { nodes: { START: { x: 0, y: 0 } } },
    flagBindings: [],
    dirty: { scene: false, title: false, flags: false },
  }
}

beforeEach(async () => {
  await resetGraphJournalForTests()
  vi.stubGlobal('indexedDB', new IDBFactory())
})

afterEach(async () => {
  await resetGraphJournalForTests()
  vi.unstubAllGlobals()
})

describe('graphJournal', () => {
  it('relit exactement l’entrée écrite', async () => {
    await writeJournalEntry(entry(4))
    expect(await readJournalEntry('doc')).toEqual(entry(4))
    expect(await readJournalEntry('autre')).toBeNull()
  })

  it('l’acquittement efface l’entrée de cet enregistrement', async () => {
    await writeJournalEntry(entry(4))
    await acknowledgeJournal('doc', 4)
    expect(await readJournalEntry('doc')).toBeNull()
  })

  it('un acquittement plus ancien laisse l’écriture plus récente en place', async () => {
    void writeJournalEntry(entry(4))
    void writeJournalEntry(entry(7, 'Plus tard'))
    await acknowledgeJournal('doc', 4)
    expect(await readJournalEntry('doc')).toEqual(entry(7, 'Plus tard'))
    await acknowledgeJournal('doc', 7)
    expect(await readJournalEntry('doc')).toBeNull()
  })

  it('écarter efface l’entrée', async () => {
    await writeJournalEntry(entry(4))
    await discardJournal('doc')
    expect(await readJournalEntry('doc')).toBeNull()
  })

  it('une seule connexion pour toute la session', async () => {
    const open = vi.spyOn(indexedDB, 'open')
    await writeJournalEntry(entry(1))
    await acknowledgeJournal('doc', 1)
    await writeJournalEntry(entry(2))
    await readJournalEntry('doc')
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('IndexedDB absent : indisponible, aucune erreur relayée, plus rien n’est tenté', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(writeJournalEntry(entry(1))).resolves.toBeUndefined()
    expect(useJournalAvailability.getState().available).toBe(false)
    expect(await readJournalEntry('doc')).toBeNull()
  })

  it('écriture refusée (contenu non clonable) : le journal se coupe pour la session', async () => {
    const broken = { ...entry(1), document: { nodes: [() => undefined] } } as unknown as JournalEntry
    await writeJournalEntry(broken)
    expect(useJournalAvailability.getState().available).toBe(false)
    await writeJournalEntry(entry(2))
    expect(await readJournalEntry('doc')).toBeNull()
  })
})
