/**
 * Vue Script (story 20.6, lot A) : chemin suivi, états mono, compteurs. Les compteurs sont
 * comparés, sur chaque fixture, à un calcul de référence fait réponse par réponse.
 */
import { describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  choiceState,
  endingSlotKey,
  followStep,
  listOpenSlots,
  nextOpenSlot,
  openingNode,
  pathAfterChoiceRemoved,
  resolveScriptPath,
  scriptChoiceChipItems,
  scriptChoiceChips,
  scriptCounters,
  scriptNodeTitle,
  scriptSlotKey,
  shortestScriptPaths,
  type ScriptChoice,
  type ScriptNode,
} from './scriptPath'
import { choiceHasNonemptyTest, countOpenTestOutcomes, isOpenTarget } from './graphChoiceLabels'
import * as sceneWordCount from './sceneWordCount'

const { countWords, readingMinutes } = sceneWordCount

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

  it('partie jouée au-delà du renvoi : la réplique relue est marquée, la suite se lit', () => {
    const played = [{ choiceIndex: 0, outcome: 2 as const }, { choiceIndex: 1 }, { choiceIndex: 1, revisits: 'START' }]
    const reading = resolveScriptPath(DOC, played)
    expect(reading.blocks.map((b) => [b.node.id, b.revisited, b.stepIndex])).toEqual([
      ['START', false, 0],
      ['A', false, 1],
      ['START', true, 2],
      ['B', false, null],
    ])
    expect(reading.ending).toEqual({ kind: 'none' })
    expect(reading.steps).toEqual(played)
    expect(reading.crumbs).toEqual(['START', '01', 'RÉUSSITE', '02', '02'])
  })

  it('réponse ramenée vers une réplique lue : les étapes gardées pour la suite d’avant ne s’y rejouent pas', () => {
    const scene = (targetOfB: string): ScriptNode[] => [
      { id: 'START', choices: [{ text: 'Vers A', targetNode: 'A' }, { text: 'Vers C', targetNode: 'C' }] },
      { id: 'A', choices: [{ text: 'Vers B', targetNode: 'B' }] },
      { id: 'B', choices: [{ text: 'La suite', targetNode: targetOfB }] },
      { id: 'D', choices: [{ text: 'Rester' }, { text: 'Vers E', targetNode: 'E' }] },
      { id: 'E' },
      { id: 'C', choices: [{ text: 'Autre branche' }] },
    ]
    const kept = [{ choiceIndex: 0 }, { choiceIndex: 0 }, { choiceIndex: 0 }, { choiceIndex: 1 }]
    expect(resolveScriptPath(scene('D'), kept).blocks.map((b) => b.node.id)).toEqual(['START', 'A', 'B', 'D', 'E'])

    const relinked = resolveScriptPath(scene('START'), kept)
    expect(relinked.blocks.map((b) => b.node.id)).toEqual(['START', 'A', 'B'])
    expect(relinked.ending).toMatchObject({ kind: 'return', targetId: 'START' })
    // Rejouée sur A, l'étape ne vaut pas non plus pour l'ouverture.
    const elsewhere = [...kept.slice(0, 3), { choiceIndex: 0, revisits: 'A' }]
    expect(resolveScriptPath(scene('START'), elsewhere).ending).toMatchObject({ kind: 'return', targetId: 'START' })
  })

  it('renvoi à travers une réplique sans réponses, et boucle sans aucune réponse', () => {
    const relay: ScriptNode[] = [
      { id: 'START', choices: [{ text: 'Vers N', targetNode: 'N' }, { text: 'Vers B', targetNode: 'B' }] },
      { id: 'N', nextNode: 'START' },
      { id: 'B', choices: [{ text: 'Vers N', targetNode: 'N' }] },
    ]
    const played = resolveScriptPath(relay, [
      { choiceIndex: 1 },
      { choiceIndex: 0 },
      { choiceIndex: 0, revisits: 'START' },
      { choiceIndex: 1, revisits: 'START' },
    ])
    expect(played.blocks.map((b) => [b.node.id, b.revisited])).toEqual([
      ['START', false], ['B', false], ['N', false], ['START', true], ['N', true], ['START', true],
    ])
    expect(played.ending).toMatchObject({ kind: 'return', targetId: 'B' })

    const loop: ScriptNode[] = [
      { id: 'START', nextNode: 'N' },
      { id: 'N', nextNode: 'START' },
    ]
    expect(resolveScriptPath(loop, [{ choiceIndex: 0, revisits: 'START' }]).ending).toMatchObject({ kind: 'return', targetId: 'START' })
  })

  it('sans START : la première réplique ouvre la scène, jamais une fin ni une barre de test', () => {
    expect(openingNode([{ id: 'END' }, { id: 't', type: 'testNode' }, { id: 'B' }, { id: 'A' }])?.id).toBe('B')
    expect(openingNode([{ id: 'B' }, { id: 'START' }])?.id).toBe('START')
    expect(resolveScriptPath(DOC.slice(1)).blocks[0].node.id).toBe('A')
    expect([...shortestScriptPaths(DOC.slice(1)).keys()]).toEqual(['A'])
  })

  it('réponse supprimée d’une réplique relue : chaque passage suit', () => {
    const twice = [{ choiceIndex: 0, outcome: 2 as const }, { choiceIndex: 1 }, { choiceIndex: 1, revisits: 'START' }]
    // START, lue deux fois : la réponse 01 retirée coupe au premier passage, la 02 au second.
    expect(pathAfterChoiceRemoved(DOC, twice, 'START', 0)).toEqual([])
    expect(pathAfterChoiceRemoved(DOC, twice, 'START', 1)).toEqual(twice.slice(0, 2))
    expect(pathAfterChoiceRemoved(DOC, twice, 'START', 2)).toBeNull()
    expect(pathAfterChoiceRemoved(DOC, twice, 'A', 0)).toEqual([twice[0], { choiceIndex: 0 }, twice[2]])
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
    ).toEqual(['ORGUEILLEUSE ≥ 5', 'TEST COMMANDEMENT · DD 11', 'RESPECT −1', 'INFLUENCE +2'])
  })

  it('puces : test sans compétence ou sans DD en brut, ligne de trait sans nom sans puce (story 20.9)', () => {
    expect(scriptChoiceChips({ text: 'a', test: 'Force:12' })).toEqual(['TEST FORCE:12'])
    expect(
      scriptChoiceChipItems({
        text: 'a',
        traitRequirements: [{ trait: '', minValue: 1 }, { trait: 'Fier', minValue: 2 }],
      }),
    ).toEqual([{ anchor: 'trait-1', label: 'FIER ≥ 2', catalog: { kind: 'trait', value: 'Fier' } }])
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
  let words = 0
  for (const node of nodes) {
    words += countWords(node.line)
    for (const choice of node.choices ?? []) {
      words += countWords(choice.text)
      if (typeof choice.text !== 'string' || !choice.text.trim()) emptyResponses += 1
      if (!isOpenTarget(choice.targetNode)) continue
      openSlots += choiceHasNonemptyTest(choice) ? countOpenTestOutcomes(choice) : 1
    }
  }
  const replies = nodes.filter((node) => node.line?.trim()).length
  return { replies, words, minutes: readingMinutes(words), openSlots, emptyResponses }
}

describe('scriptCounters', () => {
  const files = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json'))

  it.each(files)('égale la référence sur %s', (file) => {
    const nodes = readFixture(file)
    expect(scriptCounters(nodes)).toEqual(referenceCounters(nodes))
  })

  it('forgeron : valeurs relevées à la main sur la fixture', () => {
    expect(scriptCounters(readFixture('forgeron-itinerant.json'))).toEqual({
      replies: 18,
      words: 3887,
      minutes: 19,
      openSlots: 209,
      emptyResponses: 12,
    })
  })

  it('document illisible : zéros', () => {
    expect(scriptCounters(undefined)).toEqual({ replies: 0, words: 0, minutes: 0, openSlots: 0, emptyResponses: 0 })
  })

  it('suit une retouche, une réponse retirée et un retour en arrière, sans relire les autres répliques', () => {
    const nodes = readFixture('forgeron-itinerant.json') as ScriptNode[]
    const before = scriptCounters(nodes)
    const target = nodes.find((node) => (node.choices ?? []).length > 1) as ScriptNode
    const replace = (patch: Partial<ScriptNode>) =>
      nodes.map((node) => (node === target ? { ...node, ...patch } : node))
    const retouched = replace({ line: 'Trois mots neufs' })
    const withoutChoice = replace({ choices: (target.choices ?? []).slice(1) })

    const read = vi.spyOn(sceneWordCount, 'countWords')
    expect(scriptCounters(retouched)).toEqual(referenceCounters(retouched))
    const readTexts = read.mock.calls.length
    read.mockRestore()
    expect(readTexts).toBe(1 + (target.choices ?? []).length)
    expect(scriptCounters(withoutChoice)).toEqual(referenceCounters(withoutChoice))
    expect(scriptCounters(nodes)).toEqual(before)
  })
})

describe('suites vides atteignables (TAB, lot B)', () => {
  it('ordre en largeur : réponses, puis issues É. CRIT → R. CRIT ; suites directes exclues', () => {
    const keys = listOpenSlots(DOC).map(scriptSlotKey)
    expect(keys).toEqual(['START|0|0', 'START|0|3', 'START|2|-', 'A|0|-', 'M|0|-'])
  })

  it('chaque chemin fait finir la lecture sur sa suite (plus court chemin)', () => {
    for (const slot of listOpenSlots(DOC)) {
      const reading = resolveScriptPath(DOC, slot.steps)
      expect(endingSlotKey(reading.ending)).toBe(scriptSlotKey(slot))
    }
    const m = listOpenSlots(DOC).find((slot) => slot.parentNodeId === 'M')
    expect(m?.steps).toEqual([{ choiceIndex: 0, outcome: 1 }, { choiceIndex: 0 }, { choiceIndex: 0 }])
  })

  it('suivante, précédente, bouclage, départ hors suite', () => {
    const slots = listOpenSlots(DOC)
    expect(nextOpenSlot(slots, null)?.rank).toBe(1)
    expect(nextOpenSlot(slots, null, true)?.rank).toBe(5)
    expect(nextOpenSlot(slots, 'START|0|3')?.rank).toBe(3)
    expect(nextOpenSlot(slots, 'START|0|3', true)?.rank).toBe(1)
    expect(nextOpenSlot(slots, 'M|0|-')?.rank).toBe(1)
    expect(nextOpenSlot(slots, 'START|0|0', true)?.rank).toBe(5)
    expect(nextOpenSlot([], null)).toBeNull()
  })

  it('aucune suite vide : liste vide', () => {
    const closed: ScriptNode[] = [
      { id: 'START', line: 'a', choices: [{ text: 'x', targetNode: 'B' }] },
      { id: 'B', line: 'b', choices: [] },
    ]
    expect(listOpenSlots(closed)).toEqual([])
  })

  it('sur chaque fixture : chemins valides, au plus le total du fil', () => {
    for (const name of readdirSync(FIXTURES_DIR).filter((file) => file.endsWith('.json'))) {
      const nodes = readFixture(name)
      const slots = listOpenSlots(nodes)
      expect(new Set(slots.map(scriptSlotKey)).size).toBe(slots.length)
      expect(slots.length).toBeLessThanOrEqual(scriptCounters(nodes).openSlots)
      for (const slot of slots) {
        expect(endingSlotKey(resolveScriptPath(nodes, slot.steps).ending)).toBe(scriptSlotKey(slot))
      }
    }
  })

  it('forgeron : N atteignables sur 209', () => {
    const nodes = readFixture('forgeron-itinerant.json')
    expect(scriptCounters(nodes).openSlots).toBe(209)
    expect(listOpenSlots(nodes).length).toBe(125)
  })
})

describe('shortestScriptPaths (chemin Graphe → Script, story 20.7 lot B)', () => {
  it('plus court chemin par réplique, réponses puis issues ; suite directe sans étape', () => {
    const paths = shortestScriptPaths(DOC)
    expect([...paths.keys()]).toEqual(['START', 'F', 'A', 'B', 'N', 'M'])
    expect(paths.get('START')).toEqual([])
    expect(paths.get('F')).toEqual([{ choiceIndex: 0, outcome: 1 }])
    expect(paths.get('A')).toEqual([{ choiceIndex: 0, outcome: 2 }])
    expect(paths.get('B')).toEqual([{ choiceIndex: 1 }])
    expect(paths.get('N')).toEqual([{ choiceIndex: 0, outcome: 1 }, { choiceIndex: 0 }])
    expect(paths.get('M')).toEqual(paths.get('N'))
  })

  it('réplique atteinte par deux chemins : le plus court ; à égalité, la première réponse', () => {
    const nodes: ScriptNode[] = [
      { id: 'START', line: 'a', choices: [{ text: '1', targetNode: 'L' }, { text: '2', targetNode: 'X' }, { text: '3', targetNode: 'X' }] },
      { id: 'L', line: 'l', choices: [{ text: 'vers X', targetNode: 'X' }] },
      { id: 'X', line: 'x', choices: [] },
    ]
    expect(shortestScriptPaths(nodes).get('X')).toEqual([{ choiceIndex: 1 }])
  })

  it('réplique jamais atteinte : absente ; le chemin trouvé mène bien la lecture jusqu’à elle', () => {
    const nodes: ScriptNode[] = [...DOC, { id: 'ORPHAN', line: 'o', choices: [{ text: 'x', targetNode: 'A' }] }]
    const paths = shortestScriptPaths(nodes)
    expect(paths.has('ORPHAN')).toBe(false)
    for (const [id, steps] of paths) {
      expect(resolveScriptPath(nodes, steps).blocks.map((block) => block.node.id)).toContain(id)
    }
  })

  it('sans réplique : table vide', () => {
    expect(shortestScriptPaths([]).size).toBe(0)
    expect(shortestScriptPaths(null).size).toBe(0)
  })
})

describe('fin voulue (story 20.8 lot B)', () => {
  const ENDED: ScriptNode[] = [
    {
      id: 'START',
      line: 'Bonjour',
      choices: [
        { text: 'Partir', targetNode: 'END', intendedEnd: true },
        { text: 'Fuir', targetNode: 'END' },
        { text: 'Rester' },
      ],
    },
  ]

  it('« ■ FIN » au lieu de « SUITE À ÉCRIRE », hors des puces', () => {
    expect(choiceState(ENDED[0].choices![0])).toEqual({ label: '■ FIN', pending: false, intendedEnd: true })
    expect(choiceState(ENDED[0].choices![1]).label).toBe('SUITE À ÉCRIRE')
    expect(scriptChoiceChips(ENDED[0].choices![0])).not.toContain('■ FIN')
  })

  it('hors de TAB et des compteurs ; un `END` sans la marque reste à écrire', () => {
    expect(listOpenSlots(ENDED).map(scriptSlotKey)).toEqual(['START|1|-', 'START|2|-'])
    expect(scriptCounters(ENDED).openSlots).toBe(2)
  })

  it('suivie, la réponse finit la lecture sans emplacement à écrire', () => {
    expect(resolveScriptPath(ENDED, [{ choiceIndex: 0 }]).ending).toEqual({ kind: 'none' })
    expect(resolveScriptPath(ENDED, [{ choiceIndex: 1 }]).ending.kind).toBe('slot')
  })

  it('marque périmée (réponse reliée ou testée) : sans effet', () => {
    const stale: ScriptChoice[] = [
      { text: 'Relié', targetNode: 'START', intendedEnd: true },
      { ...tested(), intendedEnd: true },
    ]
    expect(choiceState(stale[0]).intendedEnd).toBeUndefined()
    expect(choiceState(stale[1]).intendedEnd).toBeUndefined()
  })
})
