/**
 * Vue Script (story 20.6, lot A) : chemin suivi, états mono, compteurs. Les compteurs sont
 * comparés, sur chaque fixture, à un calcul de référence fait réponse par réponse.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  choiceState,
  followStep,
  resolveScriptPath,
  scriptChoiceChips,
  scriptCounters,
  scriptNodeTitle,
  type ScriptChoice,
  type ScriptNode,
} from './scriptPath'
import { choiceHasNonemptyTest, countOpenTestOutcomes, isOpenTarget } from './graphChoiceLabels'
import { countDocumentWords, readingMinutes } from './sceneWordCount'

const FIXTURES_DIR = resolve(process.cwd(), '..', 'tests', 'fixtures', 'unity_dialogues', 'inputs')

function readFixture(name: string): ScriptNode[] {
  const raw = JSON.parse(readFileSync(join(FIXTURES_DIR, name), 'utf-8').replace(/^\ufeff/, ''))
  return Array.isArray(raw) ? raw : raw.nodes
}

const tested = (outcomes: Partial<Record<'cf' | 'f' | 's' | 'cs', string>> = {}): ScriptChoice => ({
  text: 'Réponse testée',
  test: 'Raison+Artisanat:12',
  testCriticalFailureNode: outcomes.cf,
  testFailureNode: outcomes.f,
  testSuccessNode: outcomes.s,
  testCriticalSuccessNode: outcomes.cs,
})

/** START (réponse 01 testée, 02 vers B, 03 vide) → issues A (réussite), F (échec). */
const DOC: ScriptNode[] = [
  {
    id: 'START',
    speaker: 'Grish',
    line: 'Bonjour.',
    choices: [tested({ s: 'A', f: 'F' }), { text: 'Vers B', targetNode: 'B' }, { text: '' }],
  },
  { id: 'A', title: 'Réussite', speaker: 'Grish', line: 'Bien.', status: 'accepted', choices: [{ text: 'Encore', targetNode: 'END' }, { text: 'Retour', targetNode: 'START' }] },
  { id: 'F', title: 'Échec', speaker: 'Grish', line: 'Raté.', choices: [{ text: 'Suite', targetNode: 'N' }] },
  { id: 'N', title: 'Narration', speaker: 'Grish', line: 'Il part.', nextNode: 'M' },
  { id: 'M', title: 'Fin', speaker: 'Grish', line: 'Silence.', choices: [{ text: 'Rien' }] },
  { id: 'B', title: 'Branche B', speaker: 'Grish', line: 'B.', choices: [] },
]

describe('resolveScriptPath', () => {
  it('sans chemin gardé : réponse 01 à chaque bloc, issue RÉUSSITE, jusqu’à un emplacement', () => {
    const reading = resolveScriptPath(DOC)
    expect(reading.blocks.map((b) => b.node.id)).toEqual(['START', 'A'])
    expect(reading.blocks[0].link).toBeNull()
    expect(reading.blocks[1].link).toBe('RÉPONSE 01 · RÉUSSITE')
    expect(reading.crumbs).toEqual(['START', '01', 'RÉUSSITE', '01'])
    expect(reading.ending).toEqual({
      kind: 'slot',
      link: 'RÉPONSE 01',
      parentNodeId: 'A',
      choiceIndex: 0,
      outcome: null,
      speaker: 'Grish',
    })
  })

  it('issue ÉCHEC : le bloc suivant est la cible de testFailureNode ; une réplique sans réponses se suit seule', () => {
    const reading = resolveScriptPath(DOC, [{ choiceIndex: 0, outcome: 1 }])
    expect(reading.blocks.map((b) => b.node.id)).toEqual(['START', 'F', 'N', 'M'])
    expect(reading.blocks[1].link).toBe('RÉPONSE 01 · ÉCHEC')
    expect(reading.blocks[2]).toMatchObject({ link: 'RÉPONSE 01', stepIndex: null, step: null })
    expect(reading.blocks[3]).toMatchObject({ link: 'SUITE', stepIndex: 2 })
    expect(reading.steps).toEqual([{ choiceIndex: 0, outcome: 1 }, { choiceIndex: 0 }, { choiceIndex: 0 }])
    expect(reading.crumbs).toEqual(['START', '01', 'ÉCHEC', '01', '01'])
  })

  it('issue sans suite : emplacement relié à l’issue', () => {
    const reading = resolveScriptPath(DOC, [{ choiceIndex: 0, outcome: 3 }])
    expect(reading.ending).toMatchObject({ kind: 'slot', parentNodeId: 'START', choiceIndex: 0, outcome: 3, link: 'RÉPONSE 01 · R. CRIT' })
  })

  it('suivre une autre réponse tronque le chemin après le bloc', () => {
    const steps = resolveScriptPath(DOC, [{ choiceIndex: 0, outcome: 1 }]).steps
    const next = followStep(steps, 0, 1)
    expect(next).toEqual([{ choiceIndex: 1 }])
    const reading = resolveScriptPath(DOC, next)
    expect(reading.blocks.map((b) => b.node.id)).toEqual(['START', 'B'])
    expect(reading.ending).toEqual({ kind: 'none' })
  })

  it('renvoi vers une réplique déjà affichée : « → titre » sans redérouler', () => {
    const reading = resolveScriptPath(DOC, [{ choiceIndex: 0, outcome: 2 }, { choiceIndex: 1 }])
    expect(reading.blocks.map((b) => b.node.id)).toEqual(['START', 'A'])
    expect(reading.ending).toEqual({ kind: 'return', link: 'RÉPONSE 02', targetId: 'START', title: 'Ouverture' })
  })

  it.each([
    ['réponse supprimée', [{ choiceIndex: 0, outcome: 2 as const }, { choiceIndex: 7 }]],
    ['issue sur une réponse sans test', [{ choiceIndex: 0, outcome: 2 as const }, { choiceIndex: 0, outcome: 1 as const }]],
  ])('chemin gardé invalide (%s) : tronqué là, la suite reprend par défaut', (_label, saved) => {
    const reading = resolveScriptPath(DOC, saved)
    expect(reading.steps).toEqual([{ choiceIndex: 0, outcome: 2 }, { choiceIndex: 0 }])
  })

  it('une étape invalide ignore aussi les étapes gardées après elle', () => {
    const saved = [{ choiceIndex: 9 }, { choiceIndex: 1 }]
    expect(resolveScriptPath(DOC, saved).steps).toEqual([{ choiceIndex: 0, outcome: 2 }, { choiceIndex: 0 }])
  })

  it('scène sans réplique : aucun bloc', () => {
    expect(resolveScriptPath([])).toEqual({ blocks: [], ending: { kind: 'none' }, steps: [], crumbs: [] })
    expect(resolveScriptPath(null).blocks).toEqual([])
  })

  it('réplique sans réponses dont la suite directe est absente : emplacement de suite directe', () => {
    const reading = resolveScriptPath([{ id: 'START', speaker: 'Grish', line: 'x', nextNode: 'ghost' }])
    expect(reading.blocks.map((b) => b.node.id)).toEqual(['START'])
    expect(reading.ending).toEqual({
      kind: 'slot',
      link: 'RÉPLIQUE',
      parentNodeId: 'START',
      choiceIndex: null,
      outcome: null,
      speaker: 'Grish',
    })
  })

  it('suivre la réponse (et l’issue) déjà suivie ne tronque pas le chemin', () => {
    const steps = resolveScriptPath(DOC, [{ choiceIndex: 0, outcome: 1 }]).steps
    expect(followStep(steps, 0, 0, 1)).toEqual(steps)
    expect(followStep(steps, 0, 0)).toEqual(steps)
    expect(followStep(steps, 1, 0)).toEqual(steps)
    expect(followStep(steps, 0, 0, 2)).toEqual([{ choiceIndex: 0, outcome: 2 }])
  })

  it('cible absente du document : emplacement', () => {
    expect(resolveScriptPath([{ id: 'START', line: 'x', choices: [{ text: 'a', targetNode: 'ghost' }] }]).ending).toMatchObject({
      kind: 'slot',
      choiceIndex: 0,
    })
  })

  it('un test au niveau du nœud ne change pas le chemin (forgeron)', () => {
    const nodes = readFixture('forgeron-itinerant.json')
    const start = nodes.find((n) => n.id === 'START')!
    expect(start.test).toBeTruthy()
    const reading = resolveScriptPath(nodes)
    expect(reading.crumbs.slice(0, 3)).toEqual(['START', '01', 'RÉUSSITE'])
    expect(reading.blocks[1].node.id).toBe(start.choices![0].testSuccessNode)
    expect(['slot', 'return']).toContain(reading.ending.kind)
  })

  it('termine sur chaque fixture (boucles comprises)', () => {
    for (const file of readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json'))) {
      const nodes = readFixture(file)
      const reading = resolveScriptPath(nodes)
      expect(reading.blocks.length, file).toBeGreaterThan(0)
      expect(new Set(reading.blocks.map((b) => b.node.id)).size, file).toBe(reading.blocks.length)
    }
  })
})

describe('états mono et puces', () => {
  it.each([
    [{ text: '' }, '▲ RÉPONSE VIDE', true],
    [{ text: '   ', targetNode: 'A' }, '▲ RÉPONSE VIDE', true],
    [{ text: 'a' }, 'SUITE À ÉCRIRE', false],
    [{ text: 'a', targetNode: 'END' }, 'SUITE À ÉCRIRE', false],
    [{ text: 'a', targetNode: 'A' }, 'SUITE ÉCRITE', false],
    [tested(), '4 ISSUES · À ÉCRIRE', false],
    [tested({ s: 'A' }), '4 ISSUES · 1 ÉCRITE', false],
    [tested({ s: 'A', f: 'B' }), '4 ISSUES · 2 ÉCRITES', false],
    [tested({ s: 'A', f: 'B', cf: 'C', cs: 'D' }), '4 ISSUES · 4 ÉCRITES', false],
  ] as Array<[ScriptChoice, string, boolean]>)('%j → %s', (choice, label, pending) => {
    expect(choiceState(choice)).toEqual({ label, pending })
  })

  it('puces en capitales, moins typographique', () => {
    expect(
      scriptChoiceChips({
        text: 'a',
        traitRequirements: [{ trait: 'Orgueilleuse', minValue: 5 }],
        test: 'Force+Commandement:11',
        respectDelta: -1,
        influenceDelta: 2,
      }),
    ).toEqual(['ORGUEILLEUSE ≥ 5', 'TEST FORCE+COMMANDEMENT:11', 'RESPECT −1', 'INFLUENCE +2'])
  })

  it('titre : titre, sinon « Ouverture » pour START, sinon nom affiché', () => {
    expect(scriptNodeTitle({ id: 'START' })).toBe('Ouverture')
    expect(scriptNodeTitle({ id: 'x', title: ' Échec ' })).toBe('Échec')
    expect(scriptNodeTitle({ id: 'x', displayName: 'Voknir' })).toBe('Voknir')
    expect(scriptNodeTitle({ id: 'x' })).toBe('Sans titre')
  })
})

/** Référence : réponse par réponse, avec les fonctions de `graphChoiceLabels`. */
function referenceCounters(nodes: ScriptNode[]) {
  let openSlots = 0
  let emptyResponses = 0
  for (const node of nodes) {
    for (const choice of node.choices ?? []) {
      if (typeof choice.text !== 'string' || !choice.text.trim()) emptyResponses += 1
      if (!isOpenTarget(choice.targetNode)) continue
      openSlots += choiceHasNonemptyTest(choice) ? countOpenTestOutcomes(choice) : 1
    }
  }
  const words = countDocumentWords(nodes)
  return { replies: nodes.length, words, minutes: readingMinutes(words), openSlots, emptyResponses }
}

describe('scriptCounters', () => {
  const files = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json'))

  it.each(files)('égale la référence sur %s', (file) => {
    const nodes = readFixture(file)
    expect(scriptCounters(nodes)).toEqual(referenceCounters(nodes))
  })

  it('forgeron : valeurs relevées à la main sur la fixture', () => {
    expect(scriptCounters(readFixture('forgeron-itinerant.json'))).toEqual({
      replies: 19,
      words: 3887,
      minutes: 19,
      openSlots: 209,
      emptyResponses: 12,
    })
  })

  it('document illisible : zéros', () => {
    expect(scriptCounters(undefined)).toEqual({ replies: 0, words: 0, minutes: 0, openSlots: 0, emptyResponses: 0 })
  })
})
