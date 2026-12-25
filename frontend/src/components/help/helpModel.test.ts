/** Découpage du texte des guides et recherche locale (stories 20.22 et 11.2). */
import { describe, expect, it } from 'vitest'
import type { HelpGuide } from '../../api/help'
import { helpAnchorFromHash, helpHref, helpOriginAt, readHelpOrigin } from '../../utils/helpRoute'
import { parseHelpInline, parseHelpTarget, parseHelpText, plainHelpText } from './helpModel'
import { buildHelpIndex, helpCountLabel, searchHelp } from './helpSearch'
import { readingSectionAt } from './useReadingSection'

describe('texte des guides', () => {
  it('paragraphes, puces et listes numérotées, collés ou non', () => {
    expect(parseHelpText('Un\ndeux.\n\n- a\n- b\n  suite')).toEqual([
      { kind: 'paragraph', text: 'Un deux.' },
      { kind: 'list', ordered: false, items: ['a', 'b suite'] },
    ])
    expect(parseHelpText('Quatre portées :\n1. **réponse**\n2. scène\n- puce')).toEqual([
      { kind: 'paragraph', text: 'Quatre portées :' },
      { kind: 'list', ordered: true, items: ['**réponse**', 'scène'] },
      { kind: 'list', ordered: false, items: ['puce'] },
    ])
  })

  it('tableau : en-tête et rangées ; sans filet, du texte', () => {
    expect(parseHelpText('| Touche | Action |\n|---|---|\n| R | Rejouer |\n| J | Jouer d’ici |')).toEqual([
      { kind: 'table', head: ['Touche', 'Action'], rows: [['R', 'Rejouer'], ['J', 'Jouer d’ici']] },
    ])
    expect(parseHelpText('| a | b |')).toEqual([{ kind: 'paragraph', text: '| a | b |' }])
  })

  it('image seule sur sa ligne ; dans une phrase, son texte', () => {
    expect(parseHelpText('Avant.\n![Une réplique](reponses "Vue Script.")\nAprès.')).toEqual([
      { kind: 'paragraph', text: 'Avant.' },
      { kind: 'image', name: 'reponses', alt: 'Une réplique', caption: 'Vue Script.' },
      { kind: 'paragraph', text: 'Après.' },
    ])
    expect(parseHelpInline('Voir ![le bouton](x) ici')).toEqual([{ text: 'Voir le bouton ici' }])
  })

  it('gras, code, didascalie, lien ; un marqueur non fermé reste du texte', () => {
    expect(parseHelpInline('**réponse** : `CTRL+K` et *seul')).toEqual([
      { text: 'réponse', strong: true },
      { text: ' : ' },
      { text: 'CTRL+K', code: true },
      { text: ' et *seul' },
    ])
    expect(parseHelpInline('*Il retient la barque.*')).toEqual([{ text: '*Il retient la barque.*', direction: true }])
    expect(parseHelpInline('Détails : [Jouer](jouer.md#choisir)')).toEqual([
      { text: 'Détails : ' },
      { text: 'Jouer', link: { guideId: 'jouer', sectionId: 'choisir' } },
    ])
  })

  it.each(['https://exemple.test', 'javascript:alert', '//exemple.test', '/fiches', '../SECURITY.md', 'jouer.md?x=1', ''])(
    'lien refusé « %s » : son texte seul',
    (target) => {
      expect(parseHelpTarget(target)).toBeNull()
      expect(parseHelpInline(`Voir [ceci](${target}).`)).toEqual([{ text: 'Voir ceci.' }])
    },
  )

  it('texte lu : sans balisage', () => {
    expect(plainHelpText('Voir **Garder**.\n\n- `R` [rejoue](jouer.md)\n\n![alt](x "Légende.")\n\n| A | B |\n|--|--|\n| 1 | 2 |')).toBe(
      'Voir Garder. R rejoue Légende. A · B 1 · 2',
    )
  })
})

const GUIDES: HelpGuide[] = [
  {
    id: 'premiers-pas',
    title: 'Premiers pas',
    sections: [
      { id: 'en-bref', title: 'En bref', text: 'Construction d’un dialogue.' },
      { id: 'ajouter-un-test', title: 'Ajouter un test', text: 'Cliquer sur **Générer les issues** (4 générations).' },
    ],
  },
  {
    id: 'jouer',
    title: 'Jouer une scène',
    sections: [
      { id: 'tests-et-issues', title: 'Tests et issues', text: 'L’issue est calculée. Une Réponse par touche.' },
      { id: 'reponses', title: 'Réponses', text: 'Choix de la réponse au clavier.' },
    ],
  },
]
const index = buildHelpIndex(GUIDES)
const found = (query: string) => searchHelp(index, query)?.map((r) => `${r.guideId}#${r.sectionId}`)

describe('recherche dans l’aide', () => {
  it('accents, casse et apostrophes sans effet', () => {
    const expected = ['jouer#reponses', 'jouer#tests-et-issues']
    for (const query of ['reponse', 'RÉPONSE', 'réponse', '  réponse ']) expect(found(query)).toEqual(expected)
    expect(found("l'issue")).toEqual(['jouer#tests-et-issues'])
    expect(found('l’issue')).toEqual(found("l'issue"))
  })

  it('plusieurs mots : tous présents, le titre d’abord', () => {
    expect(found('test issue')).toEqual(['jouer#tests-et-issues', 'premiers-pas#ajouter-un-test'])
    expect(found('test lac')).toEqual([])
    expect(found('réponse ?')).toEqual(found('réponse'))
  })

  it('une lettre ou des espaces : pas de recherche', () => {
    for (const query of ['', 'a', '   ', ' r ']) expect(searchHelp(index, query)).toBeNull()
  })

  it('le texte sous le titre d’un guide porte le nom du guide', () => {
    expect(found('premiers pas')).toEqual(['premiers-pas#en-bref'])
  })

  it('extrait autour du premier mot trouvé, sans balisage, toutes les occurrences surlignées', () => {
    const [result] = searchHelp(index, 'issue')!
    expect(result!.title.filter((s) => s.highlight).map((s) => s.text)).toEqual(['issue'])
    expect(searchHelp(index, 'génér')![0]!.excerpt).toEqual([
      { text: 'Cliquer sur ', highlight: false },
      { text: 'Génér', highlight: true },
      { text: 'er les issues (4 ', highlight: false },
      { text: 'génér', highlight: true },
      { text: 'ations).', highlight: false },
    ])
    const long = buildHelpIndex([{ id: 'g', title: 'G', sections: [{ id: 's', title: 'S', text: `${'mot '.repeat(60)}cible ${'fin '.repeat(60)}` }] }])
    const text = searchHelp(long, 'cible')![0]!.excerpt.map((s) => s.text).join('')
    expect(text).toMatch(/^…mot .*cible fin .* …$/)
    expect(text.length).toBeLessThan(200)
  })

  it('compte', () => {
    expect([0, 1, 7].map(helpCountLabel)).toEqual(['0 RÉSULTAT', '1 RÉSULTAT', '7 RÉSULTATS'])
  })
})

describe('adresse et retour', () => {
  it('adresse d’un guide, hash mal encodé gardé brut', () => {
    expect(helpHref('lot-et-revue', 'lancer-un-lot')).toBe('/aide?guide=lot-et-revue#lancer-un-lot')
    expect(helpHref()).toBe('/aide')
    expect(helpAnchorFromHash('#%E0%A4%A')).toBe('%E0%A4%A')
    expect(helpAnchorFromHash('#lancer%20un-lot')).toBe('lancer un-lot')
  })

  it('écran quitté : scène, titre et vue ; autres écrans par leur nom', () => {
    expect(helpOriginAt('/scene', '?scene=lac&vue=graphe', 'Le passeur du lac')).toEqual({
      path: '/scene?scene=lac&vue=graphe',
      label: 'Retour à la scène',
      detail: 'Le passeur du lac · Graphe',
    })
    expect(helpOriginAt('/scene', '?scene=lac&vue=jouer', null)?.detail).toBe('Jouer')
    expect(helpOriginAt('/scene', '', null)).toEqual({ path: '/scene', label: 'Toutes les scènes' })
    const labels = ['/reglages', '/fiches', '/profils', '/usage', '/admin', '/login'].map((path) => helpOriginAt(path, '', null)?.label)
    expect(labels).toEqual([
      'Retour aux réglages',
      'Retour aux fiches',
      'Retour aux profils',
      "Retour à l'usage",
      "Retour à l'administration",
      'Retour à la connexion',
    ])
    expect(helpOriginAt('/aide', '?guide=jouer', null)).toBeNull()
  })

  it.each(['https://exemple.test', '//exemple.test', '/\\exemple.test', 'scene', '', '/aide?guide=jouer'])(
    'origine ignorée : « %s »',
    (path) => {
      expect(readHelpOrigin({ from: { path, label: 'Retour' } })).toBeNull()
    },
  )

  it('origine lue dans l’historique', () => {
    const from = { path: '/scene?scene=lac&vue=script', label: 'Retour à la scène', detail: 'Lac · Script' }
    expect(readHelpOrigin({ from })).toEqual(from)
    for (const state of [null, undefined, {}, { from: null }, { from: { path: '/scene' } }, 'x']) expect(readHelpOrigin(state)).toBeNull()
  })
})

describe('section en cours de lecture', () => {
  const tops = [{ id: 'a', top: -300 }, { id: 'b', top: 40 }, { id: 'c', top: 400 }]
  it('la dernière passée sous le bord ; la dernière tout court en bas du guide', () => {
    expect(readingSectionAt(tops, false)).toBe('b')
    expect(readingSectionAt(tops, true)).toBe('c')
    expect(readingSectionAt([{ id: 'a', top: 200 }], false)).toBe('a')
    expect(readingSectionAt([], true)).toBeNull()
  })
})
