/**
 * Journal IndexedDB (ADR-006, story 20.28) sur une vraie implémentation d'IndexedDB.
 */
import { IDBDatabase, IDBFactory, IDBTransaction } from 'fake-indexeddb'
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

const DOC = { userId: 'ana', documentId: 'doc' }

function entry(seq: number, line = 'Bonjour'): JournalEntry {
  return {
    ...DOC,
    seq,
    baseRevision: 3,
    savedAt: 1_700_000_000_000,
    document: { schemaVersion: UNITY_SCHEMA_VERSION, nodes: [{ id: 'START', speaker: 'PNJ', line }] },
    scene: null,
    layout: { nodes: { START: { x: 0, y: 0 } } },
    flagBindings: [],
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
    expect(await readJournalEntry(DOC)).toEqual(entry(4))
    expect(await readJournalEntry({ ...DOC, documentId: 'autre' })).toBeNull()
  })

  it('l’acquittement efface l’entrée de cet enregistrement', async () => {
    await writeJournalEntry(entry(4))
    await acknowledgeJournal(DOC, 4)
    expect(await readJournalEntry(DOC)).toBeNull()
  })

  it('un acquittement plus ancien laisse l’écriture plus récente en place', async () => {
    void writeJournalEntry(entry(4))
    void writeJournalEntry(entry(7, 'Plus tard'))
    await acknowledgeJournal(DOC, 4)
    expect(await readJournalEntry(DOC)).toEqual(entry(7, 'Plus tard'))
    await acknowledgeJournal(DOC, 7)
    expect(await readJournalEntry(DOC)).toBeNull()
  })

  it('onglet fermé sur la dernière frappe : sa copie est déjà partie, même derrière une écriture en cours', async () => {
    await writeJournalEntry(entry(1))
    const begun = vi.spyOn(IDBDatabase.prototype, 'transaction')
    const committed = vi.spyOn(IDBTransaction.prototype, 'commit')
    const writes = [writeJournalEntry(entry(4, 'Pas une de mo')), writeJournalEntry(entry(7, 'Pas une de moins.'))]
    // Aucun `await` avant ces lignes : une page qui disparaît n'exécute plus rien.
    expect(begun).toHaveBeenCalledTimes(2)
    expect(committed).toHaveBeenCalledTimes(2)
    await Promise.all(writes)
    expect(await readJournalEntry(DOC)).toEqual(entry(7, 'Pas une de moins.'))
  })

  it('écarter efface l’entrée', async () => {
    await writeJournalEntry(entry(4))
    await discardJournal(DOC)
    expect(await readJournalEntry(DOC)).toBeNull()
  })

  it('une seule connexion pour toute la session', async () => {
    const open = vi.spyOn(indexedDB, 'open')
    await writeJournalEntry(entry(1))
    await acknowledgeJournal(DOC, 1)
    await writeJournalEntry(entry(2))
    await readJournalEntry(DOC)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('IndexedDB absent : indisponible, aucune erreur relayée, plus rien n’est tenté', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(writeJournalEntry(entry(1))).resolves.toBeUndefined()
    expect(useJournalAvailability.getState().available).toBe(false)
    expect(await readJournalEntry(DOC)).toBeNull()
  })

  it('écriture refusée (contenu non clonable) : le journal se coupe pour la session', async () => {
    const broken = { ...entry(1), document: { nodes: [() => undefined] } } as unknown as JournalEntry
    await writeJournalEntry(broken)
    expect(useJournalAvailability.getState().available).toBe(false)
    await writeJournalEntry(entry(2))
    expect(await readJournalEntry(DOC)).toBeNull()
  })

  it('un poste partagé : un compte ne voit, n’efface ni n’acquitte la saisie d’un autre', async () => {
    const other = { ...DOC, userId: 'marc' }
    await writeJournalEntry(entry(4))
    expect(await readJournalEntry(other)).toBeNull()

    await writeJournalEntry({ ...entry(2, 'De Marc'), ...other })
    await acknowledgeJournal(other, 9)
    expect(await readJournalEntry(other)).toBeNull()
    await discardJournal(other)
    expect(await readJournalEntry(DOC)).toEqual(entry(4))
  })
})

describe('graphJournal — entrées d’avant les comptes (v2)', () => {
  const former: Partial<JournalEntry> = { ...entry(4), dirty: { scene: false, title: true, flags: false } }
  delete former.userId

  beforeEach(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('DialogueGenerator_GraphJournal', 2)
      request.onerror = () => reject(request.error)
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('entries', { keyPath: 'documentId' })
        store.put(former)
        store.put({ ...former, documentId: 'autre' })
      }
      request.onsuccess = () => {
        request.result.close()
        resolve()
      }
    })
  })

  it('reviennent au premier compte qui rouvre la scène, et à lui seul ensuite', async () => {
    expect(await readJournalEntry(DOC)).toEqual({ ...former, userId: 'ana' })
    expect(await readJournalEntry({ ...DOC, userId: 'marc' })).toBeNull()
    expect(await readJournalEntry(DOC)).toEqual({ ...former, userId: 'ana' })
    expect(await readJournalEntry({ userId: 'marc', documentId: 'autre' })).toMatchObject({ userId: 'marc' })
  })

  it('ne remplacent pas une saisie plus récente du compte', async () => {
    await writeJournalEntry(entry(7, 'Plus tard'))
    expect(await readJournalEntry(DOC)).toEqual(entry(7, 'Plus tard'))
  })
})
