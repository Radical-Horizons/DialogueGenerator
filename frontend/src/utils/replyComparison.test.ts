import { describe, expect, it, vi } from 'vitest'
import {
  compareReplies,
  compareTexts,
  filterReplyCandidates,
  replyCandidates,
  replyContent,
  type ComparedText,
  type ComparisonRow,
} from './replyComparison'
import type { ScriptNode } from './scriptPath'

const node = (over: Record<string, unknown> = {}): ScriptNode =>
  ({ id: 'a', title: 'Titre', speaker: 'Grish', line: 'Bonjour.', choices: [], ...over }) as ScriptNode

const compare = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  compareReplies(replyContent(node(a)), replyContent(node({ id: 'b', ...b })))

const marked = ({ text, marks }: ComparedText) => marks.map((mark) => text.slice(mark.start, mark.end))
type RowOf = {
  line: Extract<ComparisonRow, { kind: 'title' | 'speaker' | 'line' }>
  mechanics: Extract<ComparisonRow, { kind: 'mechanics' }>
  choice: Extract<ComparisonRow, { kind: 'choice' }>
}
const row = <K extends keyof RowOf>(rows: ComparisonRow[], kind: K, label?: string) =>
  rows.find((r) => r.kind === kind && (!label || r.label === label)) as RowOf[K]

const dialogue = { dialogue: true }

describe('compareTexts', () => {
  it('deux mots échangés : soulignés dans chaque colonne', () => {
    const { same, form, cells } = compareTexts('votre anneau, votre lame', 'votre lame, votre anneau', dialogue)
    expect(same).toBe(false)
    expect(form).toBeNull()
    expect(marked(cells[0]).join(' ')).toMatch(/anneau|lame/)
    expect(marked(cells[1]).join(' ')).toMatch(/anneau|lame/)
  })

  it('échanger les répliques échange les colonnes d’un mot remplacé', () => {
    const one = compareTexts('Prenez la lame.', 'Prenez la dague.', dialogue).cells
    const two = compareTexts('Prenez la dague.', 'Prenez la lame.', dialogue).cells
    expect([marked(one[0]), marked(one[1])]).toEqual([['lame'], ['dague']])
    expect([marked(two[0]), marked(two[1])]).toEqual([['dague'], ['lame']])
  })

  it('le même mot en didascalie d’un côté, dit de l’autre : marqué des deux', () => {
    const { cells, form } = compareTexts('*Silence.* Venez.', 'Silence. Venez.', dialogue)
    expect(form).toBeNull()
    expect(marked(cells[0]).join('')).toContain('Silence')
    expect(marked(cells[1]).join('')).toContain('Silence')
    expect(marked(cells[0]).join('')).not.toContain('Venez')
  })

  it('l’espace n’est souligné qu’entre deux mots marqués du même passage', () => {
    const { cells } = compareTexts('Prenez la vieille lame.', 'Prenez la.', dialogue)
    expect(marked(cells[0])).toEqual(['vieille lame'])
    const across = compareTexts('*Il rit.* Assez.', '', dialogue)
    expect(marked(across.cells[0])).toEqual(['Il rit.', 'Assez.'])
  })

  it('espaces ou sauts de ligne seulement : différent, dit « espaces », rien de souligné', () => {
    for (const other of ['Bonjour  maître.', 'Bonjour\nmaître.', 'Bonjour maître. ']) {
      const result = compareTexts('Bonjour maître.', other, dialogue)
      expect(result).toMatchObject({ same: false, form: 'spaces' })
      expect(result.cells.flatMap((cell) => cell.marks)).toEqual([])
    }
  })

  it('astérisques seulement : différent, dit « astérisques »', () => {
    expect(compareTexts('*Il rit.* *Il sort.*', '*Il rit. Il sort.*', dialogue)).toMatchObject({
      same: false,
      form: 'asterisks',
    })
  })

  it('positions brutes UTF-16 après une didascalie et un emoji', () => {
    const { cells } = compareTexts('*Il rit 😀.* Oui, maître.', '*Il rit 😀.* Oui, voyageur.', dialogue)
    expect(marked(cells[0])).toEqual(['maître'])
    expect(marked(cells[1])).toEqual(['voyageur'])
  })

  it('titre et locuteur : un astérisque y est un caractère', () => {
    expect(compareTexts('Le *nain*', 'Le nain', { dialogue: false }).cells[0].marks.length).toBeGreaterThan(0)
  })
})

describe('compareReplies', () => {
  it('même contenu : aucune rangée différente', () => {
    const { rows, different } = compare({}, {})
    expect(different).toBe(0)
    expect(rows.map((r) => r.label)).toEqual(['TITRE', 'LOCUTEUR', 'RÉPLIQUE', 'MÉCANIQUES'])
  })

  it('espaces seulement : jamais « même contenu »', () => {
    const { rows, different } = compare({}, { line: 'Bonjour. ' })
    expect(different).toBe(1)
    expect(row(rows, 'line')).toMatchObject({ same: false, form: 'spaces' })
  })

  it('2 réponses contre 4 : alignées par rang, 03 et 04 d’un seul côté, sans mot souligné', () => {
    const choices = ['Un.', 'Deux.', 'Trois.', 'Quatre.'].map((text) => ({ text }))
    const { rows, different } = compare({ choices: choices.slice(0, 2) }, { choices })
    expect(different).toBe(2)
    expect(row(rows, 'choice', 'RÉPONSE 02').same).toBe(true)
    for (const label of ['RÉPONSE 03', 'RÉPONSE 04']) {
      const only = row(rows, 'choice', label)
      expect(only.cells[0]).toBeNull()
      expect(only.cells[1]).toMatchObject({ onlyHere: true, marks: [] })
    }
  })

  it('où mène une réponse ne compte pas', () => {
    const { different } = compare(
      { choices: [{ text: 'Un.', targetNode: 'x', choiceId: 'c1' }] },
      { choices: [{ text: 'Un.', intendedEnd: true, choiceId: 'c2' }] },
    )
    expect(different).toBe(0)
  })

  it('DD différent : puce marquée des deux côtés, les autres non', () => {
    const { rows } = compare(
      { choices: [{ text: 'Un.', test: 'Raison+Artisanat:12', respectDelta: 1 }] },
      { choices: [{ text: 'Un.', test: 'Raison+Artisanat:14', respectDelta: 1 }] },
    )
    const choice = row(rows, 'choice')
    expect(choice.same).toBe(false)
    for (const cell of choice.cells) {
      expect(cell!.chips.filter((chip) => chip.marked)).toHaveLength(1)
      expect(cell!.chips.filter((chip) => !chip.marked)).toHaveLength(1)
    }
  })

  const flagIs = (equals: boolean) => ({
    combinator: 'AND',
    items: [{ kind: 'flag_bool', flagId: 'FORGE_VUE', equals }],
  })
  it.each([
    ['trait', { traitRequirements: [{ trait: 'Loyale', minValue: 5 }] }, { traitRequirements: [{ trait: 'Loyale', minValue: 7 }] }],
    [
      'effet',
      { choiceEffects: [{ kind: 'set_bool', flagId: 'FORGE_VUE', value: true }] },
      { choiceEffects: [{ kind: 'set_bool', flagId: 'FORGE_VUE', value: false }] },
    ],
    ['condition', { visibilityConditions: flagIs(true) }, { visibilityConditions: flagIs(false) }],
  ])('%s d’une réponse différent : puce marquée des deux côtés', (_kind, a, b) => {
    const cells = row(compare({ choices: [{ text: 'Un.', ...a }] }, { choices: [{ text: 'Un.', ...b }] }).rows, 'choice').cells
    for (const cell of cells) expect(cell!.chips.map((chip) => chip.marked)).toEqual([true])
    expect(cells[0]!.chips[0].label).not.toBe(cells[1]!.chips[0].label)
  })

  it('condition d’entrée différente : ENTRÉE marquée des deux côtés', () => {
    const { rows } = compare({ visibilityConditions: flagIs(true) }, { visibilityConditions: flagIs(false) })
    expect(row(rows, 'mechanics').cells.map((cell) => cell.find((part) => part.label === 'ENTRÉE')!.marked)).toEqual([true, true])
  })

  it('deux tests qui ne diffèrent que par la caractéristique : la puce la montre', () => {
    const { rows } = compare(
      { choices: [{ text: 'Un.', test: 'Raison+Artisanat:12' }] },
      { choices: [{ text: 'Un.', test: 'Force+Artisanat:12' }] },
    )
    const [left, right] = row(rows, 'choice').cells
    expect(left!.chips[0].label).not.toBe(right!.chips[0].label)
    expect(left!.chips[0].marked && right!.chips[0].marked).toBe(true)
  })

  describe('test structuré (`skillCheck`)', () => {
    const CHECK = { attributeId: 'raison', attributeLabel: 'Raison', skillId: 'artisanat', skillLabel: 'Artisanat', dc: 12 }
    const chips = (left: object | undefined, right: object | undefined) => {
      const { rows } = compare({ choices: [{ text: 'Un.', skillCheck: left }] }, { choices: [{ text: 'Un.', skillCheck: right }] })
      return row(rows, 'choice').cells.map((cell) => cell!.chips)
    }

    it('DD différent : puce marquée des deux côtés, dite comme celle de `test`', () => {
      expect(chips(CHECK, { ...CHECK, dc: 14 })).toEqual([
        [{ label: 'TEST ARTISANAT · DD 12', marked: true }],
        [{ label: 'TEST ARTISANAT · DD 14', marked: true }],
      ])
    })

    it('présent d’un seul côté : marqué là', () => {
      expect(chips(CHECK, undefined)).toEqual([[{ label: 'TEST ARTISANAT · DD 12', marked: true }], []])
    })

    it('caractéristique ou modificateur différent : la puce le montre', () => {
      for (const other of [{ ...CHECK, attributeId: 'force', attributeLabel: 'Force' }, { ...CHECK, modifier: 2 }]) {
        const [[left], [right]] = chips(CHECK, other)
        expect(left.marked && right.marked).toBe(true)
        expect(left.label).not.toBe(right.label)
      }
    })

    it('issues reliées ailleurs, modificateur nul : même test', () => {
      const [[left], [right]] = chips(CHECK, { ...CHECK, modifier: 0, branches: { succès: 'x' } })
      expect(left.marked || right.marked).toBe(false)
    })
  })

  it('identifiants et note du flag : tels qu’ils sont écrits ; ENTRÉE et POSE en capitales', () => {
    const { rows } = compare(
      { cutsceneId: 'scene-2', cutsceneImageId: 'forge-1', consequences: { flag: 'forge_vue', description: 'Vu à la forge.' } },
      {},
    )
    const values = Object.fromEntries(row(rows, 'mechanics').cells[0].map((part) => [part.label, part.value]))
    expect(values).toEqual({
      ENTRÉE: 'TOUJOURS ATTEIGNABLE',
      POSE: 'FORGE_VUE = VRAI',
      'NOTE DU FLAG': 'Vu à la forge.',
      'ID DE CINÉMATIQUE': 'scene-2',
      'IMAGE DE CINÉMATIQUE': 'forge-1',
    })
  })

  it('flag posé d’un seul côté : valeur marquée des deux', () => {
    const { rows } = compare({ consequences: { flag: 'FORGE_VUE' } }, {})
    const mechanics = row(rows, 'mechanics')
    expect(mechanics.same).toBe(false)
    expect(mechanics.cells.map((cell) => cell.find((part) => part.label === 'POSE')!.marked)).toEqual([true, true])
    expect(mechanics.cells.map((cell) => cell.find((part) => part.label === 'ENTRÉE')!.marked)).toEqual([false, false])
  })

  it('une mécanique que ni la carte ni le Script ne résume : montrée seulement si elle diffère', () => {
    const label = 'REPOS LONG'
    const has = (r: ReturnType<typeof compare>) => row(r.rows, 'mechanics').cells[0].some((part) => part.label === label)
    expect(has(compare({ isLongRest: true }, { isLongRest: true }))).toBe(false)
    expect(has(compare({ isLongRest: true }, {}))).toBe(true)
  })

  it('valeurs qui ne diffèrent que par la casse : pas mises en capitales', () => {
    const { rows } = compare({ consequences: { flag: 'forge' } }, { consequences: { flag: 'Forge' } })
    const values = row(rows, 'mechanics').cells.map((cell) => cell.find((part) => part.label === 'POSE')!.value)
    expect(values[0]).not.toBe(values[1])
  })

  it('deux répliques de plusieurs milliers de caractères : marques exactes', () => {
    const words = Array.from({ length: 900 }, (_, i) => `mot${i}`)
    const other = words.map((word, i) => (i % 90 === 0 ? `autre${i}` : word))
    const { rows } = compare({ line: words.join(' ') }, { line: other.join(' ') })
    expect(marked(row(rows, 'line').cells[0])).toHaveLength(10)
  })
})

describe('liste « Comparer avec… »', () => {
  const nodes = [
    node({ id: 'START', title: 'Ouverture' }),
    node({ id: 'n1', title: 'La cicatrice', line: `${'Rien ici. '.repeat(40)}Un *vieux* four.` }),
    node({ id: 'n2', title: 'Refus', speaker: 'Grish', line: 'Échec total.' }),
    node({ id: 'n3', title: 'Autre', speaker: 'Korga', line: 'Bon.' }),
  ]
  const ids = (query: string, first = 'START') =>
    filterReplyCandidates(replyCandidates(nodes, first), query).map((match) => match.id)

  it('la réplique de départ est exclue ; sans recherche, toutes les autres', () => {
    expect(ids('')).toEqual(['n1', 'n2', 'n3'])
    expect(ids('ouverture')).toEqual([])
    expect(ids('', 'n2')).toEqual(['START', 'n1', 'n3'])
  })

  it('titre, locuteur et texte entier, sans accents ni casse', () => {
    expect(ids('cicat')).toEqual(['n1'])
    expect(ids('GRISH')).toEqual(['n1', 'n2'])
    expect(ids('échec')).toEqual(['n2'])
    expect(ids('ECHEC')).toEqual(['n2'])
    expect(ids('vieux four')).toEqual(['n1'])
    expect(ids('zzz')).toEqual([])
  })

  it('une frappe ne replie que la recherche, jamais les textes des répliques', () => {
    const candidates = replyCandidates(nodes, 'START')
    // `foldSearchText` normalise caractère par caractère : le compter revient à compter les replis.
    const normalize = vi.spyOn(String.prototype, 'normalize')
    try {
      expect(filterReplyCandidates(candidates, 'four')).toHaveLength(1)
      expect(filterReplyCandidates(candidates, 'grish')).toHaveLength(2)
      expect(normalize.mock.contexts.map(String).join('')).toBe('fourgrish')
    } finally {
      normalize.mockRestore()
    }
  })

  it('l’extrait montre le passage trouvé, même loin dans le texte', () => {
    const [match] = filterReplyCandidates(replyCandidates(nodes, 'START'), 'four')
    expect(match.excerpt.find((segment) => segment.highlight)?.text).toBe('four')
  })
})
