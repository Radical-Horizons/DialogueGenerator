import { describe, expect, it } from 'vitest'
import type { ReplyOption } from '../store/writeSlot/model'
import type { EditJournal, JournalVariants, JournalVersion } from '../types/editJournal'
import {
  MAX_JOURNAL_VERSIONS,
  appendDismissed,
  appendVersion,
  appendVersionAfter,
  followShownOption,
  legacyVersions,
  mergeEditJournals,
  readEditJournal,
  uniteVariants,
  versionMeta,
  versionRows,
} from './editJournalModel'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 10, minute)).toISOString()

const version = (id: string, minute: number, text: string, extra: Partial<JournalVersion> = {}): JournalVersion => ({
  id,
  at: at(minute),
  by: 'auteur',
  kind: 'retouchee',
  text,
  ...extra,
})

const model = (value: string | undefined) => (value ?? 'LE MODÈLE').toUpperCase()

describe('appendVersion', () => {
  it('ajoute une version avec id et heure', () => {
    const entry = appendVersion(undefined, { by: 'auteur', kind: 'retouchee', text: 'Bonjour.' }, new Date(at(5)))
    expect(entry.versions).toHaveLength(1)
    expect(entry.versions?.[0]).toMatchObject({ at: at(5), kind: 'retouchee', text: 'Bonjour.' })
    expect(entry.versions?.[0].id).toMatch(/^v-/)
  })

  it('ne refait pas une version identique à la dernière', () => {
    const first = appendVersion(undefined, { by: 'auteur', kind: 'retouchee', text: 'Même texte.' })
    const second = appendVersion(first, { by: 'auteur', kind: 'retouchee', text: 'Même texte.' })
    expect(second).toBe(first)
  })

  it('au-delà de 20, les plus anciennes ne gardent que leur heure et leur texte', () => {
    let entry = appendVersion(undefined, version('v0', 0, 'texte 0'))
    for (let i = 1; i <= MAX_JOURNAL_VERSIONS + 2; i += 1) {
      entry = appendVersion(entry, version(`v${i}`, i, `texte ${i}`))
    }
    expect(entry.versions).toHaveLength(MAX_JOURNAL_VERSIONS)
    expect(entry.summarized).toEqual([
      { at: at(0), text: 'texte 0' },
      { at: at(1), text: 'texte 1' },
      { at: at(2), text: 'texte 2' },
    ])
    expect(entry.versions?.[0].id).toBe('v3')
  })
})

describe('appendVersionAfter', () => {
  const added = { by: 'auteur', kind: 'retouchee', text: 'Après.' } as const
  const restored = { by: 'auteur', kind: 'restauree', text: 'Après.' } as const
  const kept = (entry: ReturnType<typeof appendVersionAfter>) => entry.versions?.map(({ kind, text }) => [kind, text])

  it('première version : le texte d’avant est gardé comme texte d’origine', () => {
    expect(kept(appendVersionAfter(undefined, added, { before: 'Avant.' }))).toEqual([
      ['originale', 'Avant.'],
      ['retouchee', 'Après.'],
    ])
  })

  it.each([undefined, '', '  ', 'Après.'])('rien à garder d’avant (%j) : la version seule', (before) => {
    expect(kept(appendVersionAfter(undefined, added, { before }))).toEqual([['retouchee', 'Après.']])
  })

  it('versions déjà là : une retouche n’ajoute qu’elle, une restauration garde le texte jamais consigné', () => {
    const entry = appendVersion(undefined, version('v1', 1, 'Un.'))
    expect(kept(appendVersionAfter(entry, added, { before: 'Tapé.' }))).toEqual([
      ['retouchee', 'Un.'],
      ['retouchee', 'Après.'],
    ])
    expect(kept(appendVersionAfter(entry, restored, { before: 'Tapé.', restore: true }))).toEqual([
      ['retouchee', 'Un.'],
      ['retouchee', 'Tapé.'],
      ['restauree', 'Après.'],
    ])
    expect(kept(appendVersionAfter(entry, restored, { before: 'Un.', restore: true }))).toEqual([
      ['retouchee', 'Un.'],
      ['restauree', 'Après.'],
    ])
  })

  it('restaurer le texte de la dernière version en ajoute une ; le retaper, non', () => {
    const entry = appendVersion(undefined, version('v1', 1, 'Après.'))
    expect(kept(appendVersionAfter(entry, restored, { restore: true }))).toHaveLength(2)
    expect(appendVersionAfter(entry, added)).toBe(entry)
  })
})

describe('followShownOption', () => {
  it('la dernière version générée suit l’option affichée sans en créer une', () => {
    const entry = appendVersion(undefined, version('g', 1, 'option 1', { by: 'llm', kind: 'generee', optionRank: 1, optionCount: 1 }))
    const next = followShownOption(entry, { rank: 2, count: 3, text: 'option 2', kind: 'regeneree' })
    expect(next.versions).toHaveLength(1)
    expect(next.versions?.[0]).toMatchObject({ id: 'g', kind: 'generee', optionRank: 2, optionCount: 3, text: 'option 2' })
  })

  it('après une retouche, l’option affichée devient une version de plus', () => {
    let entry = appendVersion(undefined, version('g', 1, 'option 1', { by: 'llm', kind: 'generee' }))
    entry = appendVersion(entry, version('r', 2, 'option 1 retouchée'))
    const next = followShownOption(entry, { rank: 2, count: 2, text: 'option 2', kind: 'regeneree' })
    expect(next.versions?.map((v) => v.kind)).toEqual(['generee', 'retouchee', 'regeneree'])
  })

  it('l’intention suit l’option affichée, et part avec une option qui n’en a pas (story 20.23)', () => {
    const entry = appendVersion(
      undefined,
      version('g', 1, 'option 1', { by: 'llm', kind: 'generee', intention: 'Intention 1' }),
    )
    const second = followShownOption(entry, { rank: 2, count: 2, text: 'option 2', kind: 'regeneree', intention: 'Intention 2' })
    expect(second.versions?.[0]).toMatchObject({ id: 'g', text: 'option 2', intention: 'Intention 2' })
    const third = followShownOption(second, { rank: 3, count: 3, text: 'option 3', kind: 'regeneree' })
    expect(third.versions?.[0]).not.toHaveProperty('intention')
    const added = followShownOption(
      appendVersion(entry, version('r', 2, 'retouchée')),
      { rank: 2, count: 2, text: 'option 2', kind: 'regeneree', intention: 'Intention 2' },
    )
    expect(added.versions?.[2]).toMatchObject({ kind: 'regeneree', intention: 'Intention 2' })
  })
})

describe('mergeEditJournals', () => {
  it('unit les versions par id, triées par heure, et garde l’état local des répliques touchées ici', () => {
    const local: EditJournal = {
      entries: {
        A: {
          versions: [version('a1', 1, 'un'), version('a3', 3, 'trois')],
          variants: { source: { kind: 'opening', speaker: 'X' }, options: [], shown: 0 },
        },
      },
    }
    const server: EditJournal = {
      entries: {
        A: { versions: [version('a1', 1, 'un'), version('a2', 2, 'deux')], provenance: { line: 'p', choices: {}, durationMs: 1, costUsd: 0 } },
        B: { dismissed: [{ rule: 'slop', nodeId: 'B', field: 'line', choiceId: null, span: 'x' }] },
      },
    }
    const { journal: merged } = mergeEditJournals(local, server, new Set(['A']))
    expect(merged.entries.A.versions?.map((v) => v.id)).toEqual(['a1', 'a2', 'a3'])
    expect(merged.entries.A.provenance).toBeUndefined()
    expect(merged.entries.A.variants).toBeDefined()
    expect(merged.entries.B.dismissed).toHaveLength(1)
  })

  it('garde options et provenance du serveur pour une réplique non touchée ici', () => {
    const provenance = { line: 'p', choices: {}, durationMs: 1, costUsd: 0 }
    const { journal: merged } = mergeEditJournals({ entries: { A: { versions: [version('x', 1, 'x')] } } }, { entries: { A: { provenance } } })
    expect(merged.entries.A.provenance).toEqual(provenance)
  })
})

describe('options des deux côtés', () => {
  const option = (line: string, callId: string | null, extra: Partial<ReplyOption> = {}): ReplyOption => ({
    title: '',
    line,
    choices: [],
    instructions: '',
    costUsd: 0.02,
    durationMs: 1,
    callId,
    received: callId ? { line, choices: {} } : null,
    ...extra,
  })
  const variants = (options: ReplyOption[], shown = 0): JournalVariants => ({
    source: { kind: 'opening', speaker: 'Grish' },
    options,
    shown,
  })
  const united = (mine: JournalVariants, theirs: JournalVariants) => {
    const { variants: result, displaced } = uniteVariants(mine, theirs)
    return {
      lines: result.options.map(({ line }) => line),
      shown: result.options[result.shown].line,
      displaced: displaced.map(({ line }) => line),
    }
  }

  it('deux variantes demandées chacune de son côté : les deux restent, l’affichée d’ici', () => {
    const first = option('un', 'c1')
    expect(united(variants([first, option('ici', 'c2')], 1), variants([first, option('ailleurs', 'c3')], 1))).toEqual({
      lines: ['un', 'ici', 'ailleurs'],
      shown: 'ici',
      displaced: [],
    })
  })

  it('le même appel, retouché là-bas : une seule option, avec la retouche', () => {
    const retouched = option('un, retouché', 'c1', { received: { line: 'un', choices: {} } })
    expect(united(variants([option('un', 'c1')]), variants([retouched])).lines).toEqual(['un, retouché'])
  })

  it('le même texte sans appel connu : une seule option, celle qui cite son appel', () => {
    const { variants: result } = uniteVariants(variants([option('un', null)]), variants([option('un', 'c1')]))
    expect(result.options.map(({ callId }) => callId)).toEqual(['c1'])
  })

  it('texte provisoire d’une réplique rouverte : il ne compte pas, ordre et affichée du journal', () => {
    const mine = variants([option('deux', null, { seed: true }), option('trois', 'c3')])
    expect(united(mine, variants([option('un', 'c1'), option('deux', 'c2')], 1))).toEqual({
      lines: ['un', 'deux', 'trois'],
      shown: 'deux',
      displaced: [],
    })
  })

  it('plus de quatre : l’affichée reste, la dernière en trop est rendue à part', () => {
    const mine = variants([option('a', 'ca'), option('b', 'cb'), option('c', 'cc')], 2)
    expect(united(mine, variants([option('d', 'cd'), option('e', 'ce')]))).toEqual({
      lines: ['a', 'b', 'c', 'd'],
      shown: 'c',
      displaced: ['e'],
    })
  })

  it('409 : la fusion réunit les options d’une réplique touchée ici et nomme celles en trop', () => {
    const mine = variants([option('a', 'ca'), option('b', 'cb'), option('c', 'cc'), option('d', 'cd')], 3)
    const { journal, displaced } = mergeEditJournals(
      { entries: { A: { variants: mine } } },
      { entries: { A: { variants: variants([option('a', 'ca'), option('e', 'ce')], 1) } } },
      new Set(['A']),
    )
    expect(journal.entries.A.variants?.options.map(({ line }) => line)).toEqual(['a', 'b', 'c', 'd'])
    expect(displaced).toMatchObject([{ nodeId: 'A', speaker: 'Grish', option: { callId: 'ce' } }])
  })

  it('réplique gardée ou retirée ici : ses options ne reviennent pas du serveur', () => {
    const { journal } = mergeEditJournals(
      { entries: { A: { versions: [version('a', 1, 'un')] } } },
      { entries: { A: { variants: variants([option('un', 'c1')]) } } },
      new Set(['A']),
    )
    expect(journal.entries.A.variants).toBeUndefined()
  })
})

describe('appendDismissed', () => {
  it('n’ajoute pas deux fois la même note', () => {
    const item = { rule: 'slop', nodeId: 'A', field: 'line' as const, choiceId: null, span: 'mot' }
    const once = appendDismissed(undefined, item)
    expect(appendDismissed(once, { ...item })).toBe(once)
  })
})

describe('regenerationHistory', () => {
  it('chaque entrée devient une version « Régénérée » ancienne, sans texte', () => {
    const legacy = legacyVersions([
      { timestamp: at(1), instructions: 'plus sec', generationId: 'g1' },
      { timestamp: at(2), instructions: '', generationId: 'g2' },
      { instructions: 'sans heure' },
    ])
    expect(legacy).toHaveLength(2)
    expect(legacy[0]).toMatchObject({ kind: 'regeneree', legacy: true, instruction: 'plus sec', text: '' })
    expect(legacy[1].instruction).toBeUndefined()
    expect(versionMeta(legacy[0], model)).toBe('TEXTE NON CONSERVÉ')
  })

  it('versionRows range anciennes et versions du journal par heure', () => {
    const { rows } = versionRows({ versions: [version('v', 3, 'texte')] }, [{ timestamp: at(1), generationId: 'old' }])
    expect(rows.map((row) => row.legacy)).toEqual([true, false])
  })
})

describe('versionMeta', () => {
  it('dit le modèle, l’option et les mots', () => {
    const generated = version('g', 1, 'Deux mots.', { by: 'llm', kind: 'generee', model: 'gpt-6.2-sol', optionRank: 1, optionCount: 4 })
    expect(versionMeta(generated, model)).toBe('GPT-6.2-SOL · OPTION 1 SUR 4 · 2 MOTS')
    expect(versionMeta(version('r', 2, 'Un.'), model)).toBe('À LA MAIN · 1 MOTS')
    expect(versionMeta(version('s', 3, 'Un.', { kind: 'restauree', restoredFrom: '2026-12-18T09:05:00' }), model)).toMatch(/^DEPUIS 09:05 · /)
  })
})

describe('readEditJournal', () => {
  it('ignore ce qui est mal formé', () => {
    expect(readEditJournal(null)).toEqual({ entries: {} })
    expect(readEditJournal({ entries: { A: 3, B: { versions: [{ id: 'x', text: 'ok' }, { nope: 1 }] } } }).entries).toEqual({
      B: { versions: [{ id: 'x', text: 'ok' }] },
    })
  })
})
