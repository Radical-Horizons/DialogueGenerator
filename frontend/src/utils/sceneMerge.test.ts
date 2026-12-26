import { describe, expect, it } from 'vitest'
import {
  hasRemoteText,
  mergeScene,
  remoteChanges,
  type MergeableScene,
} from './sceneMerge'
import type { SceneSheet } from './sceneSheet'

type Fields = Record<string, unknown>

const reply = (id: string, line: string, extra: Fields = {}): Fields => ({ id, speaker: 'Korga', line, ...extra })
const answer = (choiceId: string, text: string, extra: Fields = {}): Fields => ({
  choiceId,
  text,
  targetNode: 'END',
  ...extra,
})
const sheet = (extra: Partial<SceneSheet> = {}): SceneSheet => ({
  npcs: [],
  pc: null,
  place: null,
  brief: '',
  linkedEntries: [],
  ...extra,
})
const scene = (nodes: Fields[], extra: Partial<MergeableScene> = {}): MergeableScene => ({
  title: 'Atelier',
  nodes,
  flags: [],
  scene: null,
  layout: { nodes: {}, nodesLR: {} },
  ...extra,
})

const merge = (base: MergeableScene, ours: MergeableScene, theirs: MergeableScene) =>
  mergeScene(ours, remoteChanges(base, theirs))
const byId = (merged: MergeableScene) => Object.fromEntries(merged.nodes.map((node) => [node.id as string, node]))
const ids = (merged: MergeableScene) => merged.nodes.map((node) => node.id)
const texts = (node: Fields) => (node.choices as Fields[]).map((choice) => choice.text)

const SILENT = { collided: [], collidedHeader: [], restored: [] }

describe('mergeScene — champs', () => {
  const base = scene([reply('A', 'a0', { nextNode: 'B' }), reply('B', 'b0')])

  it('chacun sa réplique : les deux textes restent', () => {
    const { scene: merged, report } = merge(
      base,
      scene([reply('A', 'a, ici', { nextNode: 'B' }), reply('B', 'b0')]),
      scene([reply('A', 'a0', { nextNode: 'B' }), reply('B', 'b, ailleurs')]),
    )
    expect(byId(merged).A.line).toBe('a, ici')
    expect(byId(merged).B.line).toBe('b, ailleurs')
    expect(report).toEqual(SILENT)
  })

  it('la même réplique, deux champs : les deux restent', () => {
    const { scene: merged, report } = merge(
      base,
      scene([reply('A', 'a, ici', { nextNode: 'B' }), reply('B', 'b0')]),
      scene([reply('A', 'a0', { nextNode: 'B', title: 'Accueil', speaker: 'Marthe' }), reply('B', 'b0')]),
    )
    expect(byId(merged).A).toMatchObject({ line: 'a, ici', title: 'Accueil', speaker: 'Marthe' })
    expect(report).toEqual(SILENT)
  })

  it('le même champ des deux côtés : la saisie d’ici reste, la réplique est comptée une fois', () => {
    const { scene: merged, report } = merge(
      base,
      scene([reply('A', 'a, ici', { nextNode: 'B', title: 'Ici' }), reply('B', 'b0')]),
      scene([reply('A', 'a, ailleurs', { nextNode: 'B', title: 'Ailleurs' }), reply('B', 'b, ailleurs')]),
    )
    expect(byId(merged).A).toMatchObject({ line: 'a, ici', title: 'Ici' })
    expect(byId(merged).B.line).toBe('b, ailleurs')
    expect(report).toEqual({ ...SILENT, collided: ['A'] })
  })

  it('la même modification des deux côtés n’est pas une collision', () => {
    const both = scene([reply('A', 'a1', { nextNode: 'B' }), reply('B', 'b0')])
    expect(merge(base, both, both).report).toEqual(SILENT)
  })

  it('un champ retiré ailleurs est retiré, un champ vidé ailleurs est vidé', () => {
    const titled = scene([reply('A', 'a0', { title: 'Accueil' })])
    const { scene: merged } = merge(titled, titled, scene([reply('A', '')]))
    expect(byId(merged).A).toEqual({ id: 'A', speaker: 'Korga', line: '' })
  })

  it('le statut de relecture change des deux côtés sans faire de collision', () => {
    const { report } = merge(
      scene([reply('A', 'a0', { status: 'pending' })]),
      scene([reply('A', 'a0', { status: 'accepted' })]),
      scene([reply('A', 'a0', { status: 'rejected' })]),
    )
    expect(report).toEqual(SILENT)
  })

  it('une réplique intacte garde son objet, la liste aussi quand rien ne vient d’ailleurs', () => {
    const ours = scene([reply('A', 'a, ici', { nextNode: 'B' }), reply('B', 'b0')])
    expect(merge(base, ours, base).scene.nodes).toBe(ours.nodes)
    const { scene: merged } = merge(base, ours, scene([base.nodes[0], reply('B', 'b1')]))
    expect(merged.nodes[0]).toBe(ours.nodes[0])
  })
})

describe('mergeScene — réponses', () => {
  const base = scene([reply('A', 'a0', { choices: [answer('c0', 'Oui'), answer('c1', 'Non')] })])
  const withChoices = (...choices: Fields[]) => scene([reply('A', 'a0', { choices })])

  it('chacun sa réponse, chacun son champ', () => {
    const { scene: merged, report } = merge(
      base,
      withChoices(answer('c0', 'Oui, ici'), answer('c1', 'Non')),
      withChoices(answer('c0', 'Oui', { condition: 'FLAG_A' }), answer('c1', 'Non, ailleurs')),
    )
    expect(merged.nodes[0].choices).toEqual([
      answer('c0', 'Oui, ici', { condition: 'FLAG_A' }),
      answer('c1', 'Non, ailleurs'),
    ])
    expect(report).toEqual(SILENT)
  })

  it('une réponse ajoutée de chaque côté : les deux, à leur place', () => {
    const { scene: merged } = merge(
      base,
      withChoices(answer('c0', 'Oui'), answer('c1', 'Non'), answer('ici', 'Peut-être')),
      withChoices(answer('c0', 'Oui'), answer('ailleurs', 'Plus tard'), answer('c1', 'Non')),
    )
    expect(texts(merged.nodes[0])).toEqual(['Oui', 'Plus tard', 'Non', 'Peut-être'])
  })

  it('une réponse supprimée d’un côté et intacte de l’autre part ; réécrite, elle reste', () => {
    const without = withChoices(answer('c0', 'Oui'))
    expect(texts(merge(base, without, base).scene.nodes[0])).toEqual(['Oui'])
    expect(texts(merge(base, base, without).scene.nodes[0])).toEqual(['Oui'])

    const rewritten = withChoices(answer('c0', 'Oui'), answer('c1', 'Jamais'))
    for (const { scene: merged, report } of [merge(base, without, rewritten), merge(base, rewritten, without)]) {
      expect(texts(merged.nodes[0])).toEqual(['Oui', 'Jamais'])
      expect(report).toEqual({ ...SILENT, restored: ['A'] })
    }
  })

  it('réponses réordonnées ailleurs, réécrites ici : l’ordre d’ailleurs et le texte d’ici', () => {
    const { scene: merged } = merge(
      base,
      withChoices(answer('c0', 'Oui !'), answer('c1', 'Non')),
      withChoices(answer('c1', 'Non'), answer('c0', 'Oui')),
    )
    expect(texts(merged.nodes[0])).toEqual(['Non', 'Oui !'])
  })

  it('un lien posé de chaque côté, sur deux réponses : les deux suites restent', () => {
    const { scene: merged } = merge(
      base,
      scene([
        reply('A', 'a0', { choices: [answer('c0', 'Oui', { targetNode: 'ici' }), answer('c1', 'Non')] }),
        reply('ici', 'suite d’ici'),
      ]),
      scene([
        reply('A', 'a0', { choices: [answer('c0', 'Oui'), answer('c1', 'Non', { targetNode: 'ailleurs' })] }),
        reply('ailleurs', 'suite d’ailleurs'),
      ]),
    )
    expect(ids(merged).sort()).toEqual(['A', 'ailleurs', 'ici'])
    expect((byId(merged).A.choices as Fields[]).map((choice) => choice.targetNode)).toEqual(['ici', 'ailleurs'])
  })
})

/** L'éditeur ne lit qu'une forme : une suite ou des réponses, une cible ou les issues d'un test. */
describe('mergeScene — un lien écrit d’un côté, sa place changée de l’autre', () => {
  const paid = reply('payée', 'Réplique payée')
  const both = (base: MergeableScene, a: MergeableScene, b: MergeableScene) => [merge(base, a, b), merge(base, b, a)]
  const answersOf = (merged: MergeableScene) => byId(merged).X.choices as Fields[]

  it('une suite ici, la première réponse là-bas : la réponse mène à la suite', () => {
    const base = scene([reply('X', 'x0')])
    const followed = scene([reply('X', 'x0', { nextNode: 'payée' }), paid])
    const answered = scene([
      reply('X', 'x0', { choices: [answer('fin', 'Partir', { intendedEnd: true }), answer('c0', 'Rester')] }),
    ])
    for (const { scene: merged, report } of both(base, followed, answered)) {
      expect(byId(merged).X.nextNode).toBeUndefined()
      expect(answersOf(merged).map(({ targetNode }) => targetNode)).toEqual(['END', 'payée'])
      expect(report).toEqual(SILENT)
    }
  })

  it('une réplique insérée avant la suite que la première réponse reprend : la réponse mène à elle', () => {
    const old = reply('Y', 'y0')
    const base = scene([reply('X', 'x0', { nextNode: 'Y' }), old])
    const inserted = scene([reply('X', 'x0', { nextNode: 'payée' }), { ...paid, nextNode: 'Y' }, old])
    const answered = scene([
      reply('X', 'x0', { choices: [answer('c0', 'Neuve'), answer('c1', 'Rester', { targetNode: 'Y' })] }),
      old,
    ])
    for (const { scene: merged, report } of both(base, inserted, answered)) {
      expect(answersOf(merged).map(({ targetNode }) => targetNode)).toEqual(['END', 'payée'])
      expect(report).toEqual(SILENT)
    }
  })

  it('aucune réponse libre pour la suite : la réplique est à relire', () => {
    const base = scene([reply('X', 'x0')])
    const followed = scene([reply('X', 'x0', { nextNode: 'payée' }), paid])
    const answered = scene([
      reply('X', 'x0', { choices: [answer('c0', 'Rester', { targetNode: 'Z' })] }),
      reply('Z', 'z0'),
    ])
    for (const { scene: merged, report } of both(base, followed, answered)) {
      expect(ids(merged).sort()).toEqual(['X', 'Z', 'payée'])
      expect(answersOf(merged)[0].targetNode).toBe('Z')
      expect(report).toEqual({ ...SILENT, collided: ['X'] })
    }
  })

  it('une réponse reliée ici, testée là-bas : la cible devient l’issue Réussite, comme dans l’éditeur', () => {
    const base = scene([reply('X', 'x0', { choices: [answer('c0', 'Forcer')] })])
    const linked = scene([reply('X', 'x0', { choices: [answer('c0', 'Forcer', { targetNode: 'payée' })] }), paid])
    const tested = (extra: Fields = {}) =>
      scene([
        reply('X', 'x0', { choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force+Lutte:8', ...extra }] }),
        reply('Z', 'z0'),
      ])
    for (const { scene: merged, report } of both(base, linked, tested())) {
      expect(answersOf(merged)[0]).toEqual({
        choiceId: 'c0',
        text: 'Forcer',
        test: 'Force+Lutte:8',
        testSuccessNode: 'payée',
      })
      expect(report).toEqual(SILENT)
    }
    for (const { report } of both(base, linked, tested({ testSuccessNode: 'Z' }))) {
      expect(report).toEqual({ ...SILENT, collided: ['X'] })
    }
  })

  it('une issue écrite ici, le test retiré là-bas : elle devient la suite de la réponse', () => {
    const base = scene([reply('X', 'x0', { choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force+Lutte:8' }] })])
    const outcome = scene([
      reply('X', 'x0', {
        choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force+Lutte:8', testFailureNode: 'payée' }],
      }),
      paid,
    ])
    const untested = scene([reply('X', 'x0', { choices: [answer('c0', 'Forcer')] })])
    for (const { scene: merged, report } of both(base, outcome, untested)) {
      expect(answersOf(merged)).toEqual([answer('c0', 'Forcer', { targetNode: 'payée' })])
      expect(report).toEqual(SILENT)
    }
  })
})

describe('mergeScene — répliques ajoutées et supprimées', () => {
  const base = scene([reply('A', 'a0', { nextNode: 'B' }), reply('B', 'b0', { nextNode: 'C' }), reply('C', 'c0')])

  it('une réplique ajoutée ailleurs arrive avec son lien, après celle qui la précède', () => {
    const { scene: merged } = merge(
      base,
      scene([reply('A', 'a1', { nextNode: 'B' }), base.nodes[1], base.nodes[2]]),
      scene([base.nodes[0], reply('B', 'b0', { nextNode: 'N' }), reply('N', 'neuve', { nextNode: 'C' }), base.nodes[2]]),
    )
    expect(ids(merged)).toEqual(['A', 'B', 'N', 'C'])
    expect(byId(merged).B.nextNode).toBe('N')
    expect(byId(merged).A.line).toBe('a1')
  })

  it('une réplique isolée ajoutée ailleurs ne prend jamais la première place', () => {
    const { scene: merged } = merge(base, base, scene([...base.nodes, reply('N', 'isolée')]))
    expect(ids(merged)).toEqual(['A', 'B', 'C', 'N'])
  })

  it('supprimée ici, intacte ailleurs : elle reste supprimée', () => {
    const ours = scene([reply('A', 'a0'), base.nodes[2]])
    const { scene: merged, report } = merge(base, ours, scene([base.nodes[0], base.nodes[1], reply('C', 'c1')]))
    expect(ids(merged)).toEqual(['A', 'C'])
    expect(byId(merged).C.line).toBe('c1')
    expect(report).toEqual(SILENT)
  })

  it('supprimée ailleurs, intacte ici : elle part, et un lien posé ici vers elle tombe', () => {
    const ours = scene([
      reply('A', 'a0', { choices: [answer('c0', 'Vers C', { targetNode: 'C' })] }),
      base.nodes[1],
      base.nodes[2],
    ])
    const { scene: merged } = merge(base, ours, scene([base.nodes[0], reply('B', 'b0')]))
    expect(ids(merged)).toEqual(['A', 'B'])
    expect((byId(merged).A.choices as Fields[])[0].targetNode).toBe('END')
  })

  it('un lien posé ailleurs vers une réplique supprimée ici tombe', () => {
    const { scene: merged } = merge(
      base,
      scene([base.nodes[0], reply('B', 'b0')]),
      scene([reply('A', 'a0', { nextNode: 'C' }), base.nodes[1], base.nodes[2]]),
    )
    expect(ids(merged)).toEqual(['A', 'B'])
    expect(byId(merged).A.nextNode).toBeUndefined()
  })

  it.each(['ici', 'ailleurs'])('supprimée %s, réécrite de l’autre côté : gardée avec son lien', (deletedWhere) => {
    const deleted = scene([reply('A', 'a0', { nextNode: 'C' }), base.nodes[2]])
    const unlinked = scene([reply('A', 'a0'), base.nodes[2]])
    const rewritten = scene([base.nodes[0], reply('B', 'b, réécrite', { nextNode: 'C' }), base.nodes[2]])
    const run = (gone: MergeableScene) =>
      deletedWhere === 'ici' ? merge(base, gone, rewritten) : merge(base, rewritten, gone)

    const { scene: merged, report } = run(unlinked)
    expect(ids(merged)).toEqual(['A', 'B', 'C'])
    expect(byId(merged).A.nextNode).toBe('B')
    expect(byId(merged).B.line).toBe('b, réécrite')
    expect(report).toEqual({ ...SILENT, restored: ['B'] })

    // Raccordée par-dessus : ce lien-là est un choix, la réplique reste mais détachée.
    const { scene: bypassed } = run(deleted)
    expect(ids(bypassed)).toEqual(['A', 'B', 'C'])
    expect(byId(bypassed).A.nextNode).toBe('C')
  })

  it('supprimée ici, sa suite supprimée ailleurs : un lien tombé n’est pas une réécriture', () => {
    const { scene: merged } = merge(
      base,
      scene([reply('A', 'a0'), base.nodes[2]]),
      scene([base.nodes[0], reply('B', 'b0')]),
    )
    expect(ids(merged)).toEqual(['A'])
  })

  it('une suite écrite ailleurs après une réplique dont la suite est supprimée ici : raccordée', () => {
    const { scene: merged } = merge(
      base,
      scene([base.nodes[0], reply('B', 'b0')]),
      scene([base.nodes[0], reply('B', 'b0', { nextNode: 'N' }), reply('N', 'neuve', { nextNode: 'C' }), base.nodes[2]]),
    )
    expect(ids(merged)).toEqual(['A', 'B', 'N'])
    expect(byId(merged).B.nextNode).toBe('N')
    expect(byId(merged).N.nextNode).toBeUndefined()
  })

  it('un id en double garde ses deux répliques', () => {
    const doubled = scene([reply('A', 'première'), reply('A', 'seconde')])
    const { scene: merged } = merge(doubled, doubled, scene([reply('A', 'première'), reply('A', 'seconde, ailleurs')]))
    expect(merged.nodes.map((node) => node.line)).toEqual(['première', 'seconde, ailleurs'])
  })

  it('base inconnue : l’union des deux, une différence compte comme collision', () => {
    const { scene: merged, report } = merge(
      scene([], { title: undefined }),
      scene([reply('A', 'a, ici'), reply('B', 'b0')]),
      scene([reply('A', 'a, ailleurs'), reply('C', 'c0')]),
    )
    expect(ids(merged).sort()).toEqual(['A', 'B', 'C'])
    expect(byId(merged).A.line).toBe('a, ici')
    expect(report.collided).toEqual(['A'])
  })
})

describe('mergeScene — titre, fiche, flags et positions', () => {
  const nodes = [reply('A', 'a0')]

  it('titre : changé d’un côté il passe, des deux celui d’ici', () => {
    const base = scene(nodes)
    expect(merge(base, base, scene(nodes, { title: 'Ailleurs' })).scene.title).toBe('Ailleurs')
    const both = merge(base, scene(nodes, { title: 'Ici' }), scene(nodes, { title: 'Ailleurs' }))
    expect(both.scene.title).toBe('Ici')
    expect(both.report.collidedHeader).toEqual(['title'])
  })

  it('fiche : champ par champ', () => {
    const base = scene(nodes, { scene: sheet({ brief: 'b0' }) })
    const { scene: merged, report } = merge(
      base,
      scene(nodes, { scene: sheet({ brief: 'ici' }) }),
      scene(nodes, { scene: sheet({ brief: 'b0', tones: ['sec'] }) }),
    )
    expect(merged.scene).toEqual(sheet({ brief: 'ici', tones: ['sec'] }))
    expect(report).toEqual(SILENT)
    expect(merge(base, scene(nodes, { scene: null }), base).scene.scene).toBeNull()
    expect(merge(scene(nodes), scene(nodes), base).scene.scene).toEqual(sheet({ brief: 'b0' }))
  })

  it('flags : par identifiant ; un flag retiré d’un côté et changé de l’autre reste', () => {
    const flag = (flagId: string, initialValue: boolean) => ({ flagId, type: 'bool' as const, initialValue })
    const base = scene(nodes, { flags: [flag('A', false)] })
    const { scene: merged, report } = merge(
      base,
      scene(nodes, { flags: [flag('A', true), flag('ICI', true)] }),
      scene(nodes, { flags: [flag('AILLEURS', true)] }),
    )
    expect(merged.flags.map(({ flagId, initialValue }) => [flagId, initialValue])).toEqual([
      ['A', true],
      ['ICI', true],
      ['AILLEURS', true],
    ])
    expect(report).toEqual(SILENT)
  })

  it('positions : par id ; la même carte déplacée des deux côtés garde celle d’ici, sans collision', () => {
    const at = (x: number) => ({ x, y: 0 })
    const layout = (nodesLR: Fields, extra: Fields = {}) => ({ layout: { nodes: {}, nodesLR, ...extra } })
    const { scene: merged, report } = merge(
      scene(nodes, layout({ A: at(0), B: at(1), C: at(2) }, { direction: 'LR' })),
      scene(nodes, layout({ A: at(10), B: at(1), C: at(20) }, { direction: 'LR' })),
      scene(nodes, layout({ A: at(0), B: at(100), C: at(200), N: at(300) }, { direction: 'TB' })),
    )
    expect(merged.layout).toEqual({
      nodes: {},
      nodesLR: { A: at(10), B: at(100), C: at(20), N: at(300) },
      direction: 'TB',
    })
    expect(report).toEqual(SILENT)
  })
})

describe('remoteChanges', () => {
  it('ne garde que les répliques changées et celles qui les situent', () => {
    const line = (count: number) =>
      Array.from({ length: count }, (_, i) => reply(`n${i}`, `ligne ${i}`, { nextNode: `n${i + 1}` }))
    const after = line(100)
    after[50] = { ...after[50], line: 'réécrite' }
    const remote = remoteChanges(scene(line(100)), scene(after))
    expect(ids(remote.after)).toEqual(['n49', 'n50', 'n51'])
  })

  it('ce que le serveur retire en écrivant n’est pas une modification', () => {
    const sent = scene([reply('A', 'a0', { title: '', choices: [], nextNode: undefined })])
    const stored = scene([reply('A', 'a0')])
    expect(hasRemoteText(remoteChanges(sent, stored))).toBe(false)
  })

  it('une carte déplacée ne compte pas comme un texte', () => {
    const moved = scene([reply('A', 'a0')], { layout: { nodes: {}, nodesLR: { A: { x: 9, y: 9 } } } })
    expect(hasRemoteText(remoteChanges(scene([reply('A', 'a0')]), moved))).toBe(false)
  })
})
