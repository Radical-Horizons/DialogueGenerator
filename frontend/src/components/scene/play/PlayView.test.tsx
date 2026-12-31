/**
 * Vue Jouer (story 20.24, lot A ; board `Jouer`) : colonne sans champ, choix numérotés, résolution
 * figée et forçable, verrou expliqué, fins, rail, touches. Rien n'est écrit dans le document.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectInactive } from '../../../testFixtures/inactiveAction'
import { READ_ONLY_REASON } from '../../../utils/inactiveReasons'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import { listFlags } from '../../../api/flags'
import { getTraitAxes } from '../../../api/gddFiches'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import { useAuthStore } from '../../../store/authStore'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { useGddImageStore } from '../../../store/gddImageStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { usePlayStore } from '../../../store/playStore'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { redesignText } from '../../../theme/redesignTokens'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import { gddImageKey } from '../../../api/gddImages'
import { PlayView } from './PlayView'

vi.mock('../../../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/gddImages')>()),
  getGddImageIndex: vi.fn(async () => ({})),
  getGddImageBlob: vi.fn(async () => new Blob(['webp'])),
}))

const flagCatalog = vi.hoisted(() => ({ flags: [] as unknown[] }))
vi.mock('../../../api/flags', () => ({
  listFlags: vi.fn(async () => ({ flags: flagCatalog.flags, total: flagCatalog.flags.length })),
}))

vi.mock('../../../api/gddFiches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/gddFiches')>()),
  getTraitAxes: vi.fn(async (entryId: string) => ({ entryId, axes: [] })),
}))

function dialogue(id: string, data: Record<string, unknown>): Node {
  return { id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, speaker: 'Grish', line: `Ligne ${id}`, ...data } }
}

const TESTED = {
  text: 'Suturer sans effacer.',
  test: 'Raison+Artisanat:12',
  testCriticalFailureNode: 'n-ecrit',
  testFailureNode: 'n-echec',
  testSuccessNode: 'n-reussite',
  testCriticalSuccessNode: 'n-rcrit',
}

const NODES: Node[] = [
  dialogue('START', {
    line: '*Il lève les yeux.* Ah. Une présence.',
    choices: [
      TESTED,
      { text: 'Répare la caravane.', targetNode: 'n-caravane' },
      {
        text: 'Je me souviens de toi.',
        targetNode: 'n-caravane',
        visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'MetGrish', equals: true }] },
      },
      { text: '' },
    ],
  }),
  dialogue('n-ecrit', { title: 'Échec critique', choices: [{ text: 'Arrachez votre main.' }] }),
  dialogue('n-echec', { title: 'Échec', choices: [{ text: 'J’accepte.', targetNode: 'n-fin' }] }),
  dialogue('n-reussite', {
    title: 'Réussite',
    choices: [
      { text: 'Oui.', targetNode: 'n-suite' },
      { text: 'Non.', intendedEnd: true },
    ],
  }),
  dialogue('n-rcrit', { title: 'Réussite critique', choices: [{ text: 'Très bien.', targetNode: 'n-suite' }] }),
  dialogue('n-caravane', { title: 'Caravane', nextNode: 'n-suite' }),
  dialogue('n-suite', { title: 'Suite', choices: [{ text: 'Merci.', targetNode: 'END' }] }),
  dialogue('n-fin', { title: 'Fin' }),
]

const SCENE = 'forgeron.json'
const onOpenInScript = vi.fn()

const CAST = [{ name: 'Grish', entryId: 'grish' }, { name: 'Uresaïr', entryId: 'uresair' }]

function setGraph(nodes: Node[] = NODES, npcs = CAST) {
  useGraphStore.setState({
    documentId: SCENE,
    document: { title: 'Forgeron', nodes: [] },
    nodes,
    edges: [],
    dialogueFlagBindings: [],
    isLoading: false,
    scene: {
      npcs,
      pc: { name: 'L’Éthérée', entryId: 'etheree' },
      place: null,
      linkedEntries: [],
      brief: '',
      tones: [],
      authorProfileId: null,
    } as never,
  })
}

function setScores(attributes: Record<string, number>, skills: Record<string, number>) {
  const view = useGraphViewStore.getState()
  useGraphViewStore.setState({
    previewGameSystemsState: { ...view.previewGameSystemsState, attributes, skills },
  })
}

const onOpenInGraph = vi.fn()

let viewport: ViewportMock | null = null
afterEach(() => {
  viewport?.restore()
  viewport = null
})

function renderPlay({ width = 1440 }: { width?: number } = {}) {
  viewport = mockViewportWidth(width)
  const crumb = document.createElement('div')
  const tools = document.createElement('div')
  document.body.append(crumb, tools)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <PlayView
        sceneId={SCENE}
        loaded
        replyCount={8}
        crumbSlot={crumb}
        toolsSlot={tools}
        onOpenInScript={onOpenInScript}
        onOpenInGraph={onOpenInGraph}
        compact={width < 768}
      />
    </QueryClientProvider>,
  )
  return { ...utils, crumb, tools }
}

const choices = () => screen.getAllByTestId('play-choice')
const press = (key: string, code?: string) => fireEvent.keyDown(document.body, { key, code })

describe('PlayView (story 20.24, lot A)', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.getState().close()
    window.localStorage.clear()
    setGraph()
    setScores({ Raison: 8 }, { Artisanat: 6 })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  it('ouverture : aucune zone de saisie dans la colonne, choix numérotés, verrou et réponse vide', () => {
    renderPlay()
    const column = screen.getByTestId('play-scroller')
    expect(column.querySelector('textarea, input')).toBeNull()
    expect(within(screen.getByTestId('play-current')).getByText('Ah. Une présence.', { exact: false })).toBeInTheDocument()
    expect(choices().map((li) => li.getAttribute('data-status'))).toEqual(['playable', 'playable', 'locked', 'empty'])
    expect(within(choices()[2]).getByTestId('play-choice-reason')).toHaveTextContent('MetGrish = true')
    expect(choices()[2]).toHaveTextContent('VERROUILLÉE')
    expect(choices()[3]).toHaveTextContent('Réponse vide — rien à jouer ici, l\'écrire dans le script ›')
    expect(choices()[3]).toHaveTextContent('▲ RÉPONSE VIDE')
    expect(screen.getByText('L’ÉTHÉRÉE — CHOISIR UNE RÉPONSE')).toBeInTheDocument()
  })

  it('portraits du locuteur et du PJ ; sans image, les initiales', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:portrait')
    URL.revokeObjectURL = vi.fn()
    const entry = { version: 'v1', source: 'manual' } as never
    const [grish, player] = ['a'.repeat(32), 'b'.repeat(32)]
    const index = { [gddImageKey(grish)!]: entry, [gddImageKey(player)!]: entry }
    setGraph(NODES, [{ name: 'Grish', entryId: grish }])
    useGraphStore.setState(({ scene }) => ({ scene: { ...scene, pc: { name: 'L’Éthérée', entryId: player } } as never }))
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' } })
    useGddImageStore.setState({ index, status: 'ready' })
    try {
      renderPlay()
      expect((await screen.findAllByTestId('play-portrait'))[0]).toHaveAttribute('width', '34')
      press('é', 'Digit2')
      expect(await screen.findByTestId('play-player-portrait')).toHaveAttribute('width', '26')
      act(() => useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' } }))
      expect(screen.queryByTestId('play-portrait')).toBeNull()
      expect(screen.getAllByText('G').length).toBeGreaterThan(0)
    } finally {
      act(() => {
        useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
        useGddImageStore.getState().reset()
      })
    }
  })

  it('choix testé : score figé, « RÉUSSITE », fil et chemin du Script ; rien dans le document', () => {
    const { crumb } = renderPlay()
    const before = useGraphStore.getState().document
    press('&', 'Digit1')
    expect(screen.getByTestId('play-resolution-line')).toHaveTextContent(
      'TEST ARTISANAT · DD 12 — SCORE 14 (RAISON 8 + ARTISANAT 6) · RÉUSSITE',
    )
    expect(crumb).toHaveTextContent('START › 01 › RÉUSSITE')
    expect(useScriptPathStore.getState().paths.forgeron).toEqual([{ choiceIndex: 0, outcome: 2 }])
    expect(screen.getByText('L’ÉTHÉRÉE · RÉPONSE 1')).toBeInTheDocument()
    expect(within(screen.getByTestId('play-current')).getByText('Oui.')).toBeInTheDocument()
    expect(useGraphStore.getState().document).toBe(before)
  })

  it('forcer : la calculée barrée, « › ÉCHEC CRITIQUE, ISSUE FORCÉE », partie tronquée après ce pas', () => {
    renderPlay()
    press('1', 'Digit1')
    press('1', 'Digit1')
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: /Forcer l'issue É\. CRIT/ })[0])
    const line = screen.getByTestId('play-resolution-line')
    expect(line).toHaveTextContent('› ÉCHEC CRITIQUE, ISSUE FORCÉE')
    expect(within(line).getByText('RÉUSSITE')).toHaveStyle({ textDecoration: 'line-through' })
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(1)
    expect(within(screen.getByTestId('play-current')).getByText('Arrachez votre main.')).toBeInTheDocument()
  })

  it('score changé après coup : le pas passé garde son score figé', () => {
    renderPlay()
    press('1', 'Digit1')
    act(() => setScores({ Raison: 1 }, { Artisanat: 1 }))
    expect(screen.getByTestId('play-resolution-line')).toHaveTextContent('SCORE 14 (RAISON 8 + ARTISANAT 6) · RÉUSSITE')
  })

  it('choix verrouillé : sa touche ne fait rien ; cocher le flag le débloque', () => {
    renderPlay()
    press('3', 'Digit3')
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    fireEvent.click(within(screen.getByTestId('play-rail')).getByRole('checkbox'))
    expect(choices()[2].getAttribute('data-status')).toBe('playable')
    expect(within(screen.getByTestId('play-rail')).getByText('POSÉ')).toBeInTheDocument()
  })

  it('réponse vide : le lien ouvre le Script sur la réplique', () => {
    renderPlay()
    fireEvent.click(within(choices()[3]).getByRole('button'))
    expect(onOpenInScript).toHaveBeenCalledWith('START')
  })

  it('réplique passée : pâlie par ses couleurs, sans opacité, la courante garde les siennes (story 14.3)', () => {
    renderPlay()
    press('2', 'Digit2')
    const past = screen.getByTestId('play-past-line')
    expect(past.style.opacity).toBe('')
    expect(past.style.getPropertyValue('--dg-text-dialogue')).toBe(redesignText.past)
    expect(within(past).queryByTestId('play-current')).toBeNull()
    expect(screen.getByTestId('play-current').closest('[data-testid="play-past-line"]')).toBeNull()
  })

  it('réplique sans réponse : « Continuer » (ENTRÉE), hors chemin du Script', () => {
    renderPlay()
    press('2', 'Digit2')
    expect(screen.getByRole('button', { name: /Continuer/ })).toBeInTheDocument()
    press('Enter')
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([{ kind: 'choice', choiceIndex: 1 }, { kind: 'continue' }])
    expect(useScriptPathStore.getState().paths.forgeron).toEqual([{ choiceIndex: 1 }])
    expect(within(screen.getByTestId('play-current')).getByText('Merci.')).toBeInTheDocument()
  })

  it('partie qui repasse par l’ouverture : le chemin du Script dit que c’est là qu’elle a rejoué', () => {
    setGraph(NODES.map((node) => (node.id === 'n-caravane' ? { ...node, data: { ...node.data, nextNode: 'START' } } : node)))
    renderPlay()
    press('2', 'Digit2')
    press('Enter')
    press('1', 'Digit1')
    expect(useScriptPathStore.getState().paths.forgeron).toEqual([
      { choiceIndex: 1 },
      { choiceIndex: 0, outcome: 2, revisits: 'START' },
    ])
  })

  it('scène en lecture seule : « Écrire la suite dans le script » est inactif et dit pourquoi', () => {
    renderPlay()
    act(() => useGraphStore.setState({ canEditDocument: false }))
    press('2', 'Digit2')
    press('Enter')
    press('1', 'Digit1')
    expectInactive(
      within(screen.getByTestId('play-missing')).getByRole('button', { name: /Écrire la suite dans le script/ }),
      READ_ONLY_REASON,
    )
    act(() => useGraphStore.setState({ canEditDocument: true }))
  })

  it('suite manquante (END) puis fin voulue', () => {
    renderPlay()
    press('2', 'Digit2')
    press('Enter')
    press('1', 'Digit1')
    const missing = screen.getByTestId('play-missing')
    expect(missing).toHaveTextContent('SUITE DE LA RÉPONSE 1 — À ÉCRIRE')
    fireEvent.click(within(missing).getByRole('button', { name: /Écrire la suite dans le script/ }))
    expect(onOpenInScript).toHaveBeenCalledWith('n-suite')

    act(() => usePlayStore.getState().restart(SCENE))
    press('1', 'Digit1')
    press('2', 'Digit2')
    expect(screen.getByTestId('play-end')).toHaveTextContent('FIN DE LA SCÈNE')
  })

  it('RETOUR ARRIÈRE revient, R rejoue ; au début, « Revenir » est désactivé', () => {
    const { tools } = renderPlay()
    const backButton = within(tools).getByRole('button', { name: /Revenir à la réponse précédente/ })
    expect(backButton).toHaveAttribute('aria-disabled', 'true')
    press('1', 'Digit1')
    press('1', 'Digit1')
    expect(backButton).not.toHaveAttribute('aria-disabled')
    press('Backspace')
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(1)
    press('r')
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    expect(backButton).toHaveAttribute('aria-disabled', 'true')
  })

  it('touches ignorées dans un champ, palette ouverte ; D replie le rail', () => {
    renderPlay()
    const field = document.createElement('input')
    document.body.appendChild(field)
    field.focus()
    fireEvent.keyDown(field, { key: '1', code: 'Digit1' })
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    field.remove()

    act(() => useCommandPaletteStore.getState().open())
    press('1', 'Digit1')
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    act(() => useCommandPaletteStore.getState().close())

    press('d')
    expect(screen.getByRole('button', { name: "Déplier l'état de la partie" })).toBeInTheDocument()
  })

  it('après un clic sur une case de flag, les touches de la partie répondent encore', () => {
    renderPlay()
    const box = within(screen.getByTestId('play-rail')).getByRole('checkbox')
    box.focus()
    fireEvent.keyDown(box, { key: '1', code: 'Digit1' })
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(1)
  })

  it('touche de chiffre tenue : un seul choix joué', () => {
    renderPlay()
    press('2', 'Digit2')
    fireEvent.keyDown(document.body, { key: '1', code: 'Digit1', repeat: true })
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([{ kind: 'choice', choiceIndex: 1 }])
  })

  it('forcer l’issue déjà suivie garde la suite de la partie', () => {
    renderPlay()
    press('1', 'Digit1')
    press('1', 'Digit1')
    fireEvent.click(screen.getAllByRole('button', { name: /Forcer l'issue RÉUSSITE/ })[0])
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(2)
    expect(screen.getByTestId('play-resolution-line')).not.toHaveTextContent('ISSUE FORCÉE')
  })

  it('FLAGS : seuls les flags booléens se cochent ; compteurs et chaînes vont dans AUTRES FLAGS', () => {
    useGraphStore.setState({
      dialogueFlagBindings: [
        { flagId: 'Visites', type: 'counter', initialValue: 2 },
        { flagId: 'Humeur', type: 'string', initialValue: 'calme' },
        { flagId: 'Rencontre', type: 'boolean', initialValue: true },
      ] as never,
    })
    renderPlay()
    const rail = screen.getByTestId('play-rail')
    expect(within(rail).getAllByRole('checkbox').map((box) => box.parentElement?.textContent)).toEqual([
      'Rencontre',
      'MetGrish',
    ])
    const others = screen.getByTestId('play-sim-flags')
    expect(within(others).getByRole('spinbutton', { name: 'Compteur Visites' })).toHaveValue(2)
    expect(within(others).getByRole('textbox', { name: 'Valeur Humeur' })).toHaveValue('calme')
  })

  it('score du rail : le champ se vide sans rien écrire, une valeur valide part, l’invalide revient au départ', () => {
    renderPlay()
    const input = within(screen.getByTestId('play-rail')).getByRole('spinbutton', { name: 'Attribut Raison' })
    fireEvent.change(input, { target: { value: '' } })
    expect(input).toHaveValue(null)
    expect(useGraphViewStore.getState().previewGameSystemsState.attributes.Raison).toBe(8)
    fireEvent.blur(input)
    expect(input).toHaveValue(8)
    fireEvent.change(input, { target: { value: '-3' } })
    expect(useGraphViewStore.getState().previewGameSystemsState.attributes.Raison).toBe(-3)
    expect(input).toHaveValue(-3)
  })

  it('rail : scores des tests d’ici éditables, trace avec issue forcée et EN COURS', () => {
    renderPlay()
    const rail = screen.getByTestId('play-rail')
    expect(within(rail).getByRole('spinbutton', { name: 'Attribut Raison' })).toHaveValue(8)
    fireEvent.change(within(rail).getByRole('spinbutton', { name: 'Compétence Artisanat' }), { target: { value: '9' } })
    expect(useGraphViewStore.getState().previewGameSystemsState.skills.Artisanat).toBe(9)
    press('1', 'Digit1')
    // 8 + 9 = 17 contre DD 12 : réussite critique.
    const entries = within(rail).getAllByTestId('play-trace-entry')
    expect(entries[0]).toHaveTextContent('RÉPONSE 1 · ARTISANAT 17/12 · R. CRIT')
    expect(entries[1]).toHaveTextContent('EN COURS · 1 RÉPONSE')
    fireEvent.click(screen.getAllByRole('button', { name: /Forcer l'issue ÉCHEC/ })[0])
    expect(within(rail).getAllByTestId('play-trace-entry')[0]).toHaveTextContent('R. CRIT → ÉCHEC FORCÉ')
  })

  it('CTRL+CLIC sur une réplique jouée ouvre le Script sur elle', () => {
    renderPlay()
    press('1', 'Digit1')
    const played = document.querySelector('[data-play-node="START"]') as HTMLElement
    fireEvent.click(within(played).getByTestId('play-line'), { ctrlKey: true })
    expect(onOpenInScript).toHaveBeenCalledWith('START')
  })

  it('réponse supprimée ailleurs : partie tronquée, sans erreur', () => {
    renderPlay()
    press('2', 'Digit2')
    press('Enter')
    const start = NODES[0]
    act(() =>
      setGraph([{ ...start, data: { ...start.data, choices: [TESTED] } }, ...NODES.slice(1)]),
    )
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    expect(useScriptPathStore.getState().paths.forgeron).toEqual([])
  })

  it('scène vide : phrase d’état vide, aucune touche active', () => {
    setGraph([])
    renderPlay()
    expect(screen.getByTestId('play-empty')).toBeInTheDocument()
    press('r')
    press('Backspace')
    expect(usePlayStore.getState().games.forgeron).toBeUndefined()
  })
})

/** Lot B : flag d'ouverture, réponse à trait, deltas, réplique gardée par une condition. */
const NODES_B: Node[] = [
  dialogue('START', {
    consequences: { flag: 'MetGrish' },
    choices: [
      { text: 'Suturer.', traitRequirements: [{ trait: 'Empathique', minValue: 5 }], respectDelta: 1, targetNode: 'n-a' },
      { text: 'Partir.', respectDelta: -2, influenceDelta: 2, targetNode: 'n-garde' },
      {
        text: 'Je me souviens.',
        targetNode: 'n-a',
        visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'MetGrish', equals: true }] },
      },
    ],
  }),
  dialogue('n-a', { title: 'Accord', choices: [{ text: 'Encore.', respectDelta: -2, targetNode: 'n-garde' }] }),
  dialogue('n-garde', {
    title: 'Garde',
    consequences: { flag: 'SawGarde' },
    visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'Allie', equals: true }] },
    choices: [{ text: 'Ok.', targetNode: 'END' }],
  }),
]

describe('PlayView — moteur (story 20.24, lot B)', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.getState().close()
    window.localStorage.clear()
    setGraph(NODES_B)
    setScores({}, {})
    vi.mocked(getTraitAxes).mockResolvedValue({
      entryId: 'etheree',
      axes: [{ axis: 'Empathique ↔ Insensible', positive: 'Empathique', negative: 'Insensible', value: 20 }],
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const rail = () => screen.getByTestId('play-rail')
  const traitInput = () => within(rail()).getByRole('spinbutton', { name: 'Trait Empathique' })

  it('valeur de départ lue dans les axes du PJ de la fiche ; puce satisfaite « ✓ »', async () => {
    renderPlay()
    expect(getTraitAxes).toHaveBeenCalledWith('etheree')
    await waitFor(() => expect(traitInput()).toHaveValue(20))
    expect(within(rail()).getByText('L’ÉTHÉRÉE — TRAITS DU PJ')).toBeInTheDocument()
    expect(within(choices()[0]).getByTestId('play-chip-ok')).toHaveTextContent('EMPATHIQUE ≥ 5 ✓')
    expect(choices()[0].getAttribute('data-status')).toBe('playable')
  })

  it('route en échec : trait à 0, réponse verrouillée ; monter le trait la rend jouable sans recharger', async () => {
    vi.mocked(getTraitAxes).mockRejectedValue(new Error('réseau'))
    renderPlay()
    await waitFor(() => expect(choices()[0].getAttribute('data-status')).toBe('locked'))
    expect(traitInput()).toHaveValue(0)
    fireEvent.change(traitInput(), { target: { value: '3' } })
    expect(within(choices()[0]).getByTestId('play-choice-reason')).toHaveTextContent('EMPATHIQUE ≥ 5 — L’ÉTHÉRÉE : 3')
    expect(within(rail()).getByTestId('play-trait-note')).toHaveTextContent('VERROUILLE 1 RÉPONSE ICI')
    press('1', 'Digit1')
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([])
    fireEvent.change(traitInput(), { target: { value: '6' } })
    expect(choices()[0].getAttribute('data-status')).toBe('playable')
    expect(within(rail()).queryByTestId('play-trait-note')).toBeNull()
    expect(usePlayStore.getState().games.forgeron.traits).toEqual({ Empathique: 6 })
  })

  it('trait baissé après coup : la partie reste, seule la réplique courante relit le trait', async () => {
    renderPlay()
    await waitFor(() => expect(traitInput()).toHaveValue(20))
    press('1', 'Digit1')
    fireEvent.change(traitInput(), { target: { value: '-40' } })
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([{ kind: 'choice', choiceIndex: 0 }])
    expect(within(screen.getByTestId('play-current')).getByText('Encore.')).toBeInTheDocument()
  })

  it('respect et influence du PJ possédé : deltas cumulés, base éditée sous la valeur affichée, gardée par R', async () => {
    renderPlay()
    await waitFor(() => expect(traitInput()).toHaveValue(20))
    const relation = () => screen.getByTestId('play-relation')
    expect(within(relation()).getByText("URESAÏR — ENVERS L'ÉTHÉRÉE")).toBeInTheDocument()
    press('1', 'Digit1')
    press('1', 'Digit1')
    expect(within(relation()).getByRole('spinbutton', { name: 'Respect' })).toHaveValue(-1)
    act(() => usePlayStore.getState().restart(SCENE))
    press('2', 'Digit2')
    const influence = within(relation()).getByRole('spinbutton', { name: 'Influence' })
    expect(influence).toHaveValue(2)
    fireEvent.change(influence, { target: { value: '5' } })
    expect(usePlayStore.getState().games.forgeron.relationBase).toEqual({ respect: 0, influence: 3 })
    expect(within(relation()).getByRole('spinbutton', { name: 'Influence' })).toHaveValue(5)
    fireEvent.blur(within(relation()).getByRole('spinbutton', { name: 'Influence' }))
    act(() => usePlayStore.getState().restart(SCENE))
    expect(within(relation()).getByRole('spinbutton', { name: 'Influence' })).toHaveValue(3)
  })

  it('jauges uniques face à deux PNJ : le PNJ qui parle ne les change pas', async () => {
    setGraph([
      dialogue('START', { choices: [{ text: 'Un.', respectDelta: 1, targetNode: 'n-b' }] }),
      dialogue('n-b', { speaker: 'Korga', choices: [{ text: 'Deux.', respectDelta: 2, targetNode: 'n-c' }] }),
      dialogue('n-c', { speaker: '' }),
    ])
    renderPlay()
    const respect = () => within(screen.getByTestId('play-relation')).getByRole('spinbutton', { name: 'Respect' })
    fireEvent.change(respect(), { target: { value: '4' } })
    fireEvent.blur(respect())
    press('1', 'Digit1')
    expect(respect()).toHaveValue(5)
    press('1', 'Digit1')
    expect(respect()).toHaveValue(7)
  })

  it('aucun PJ possédé : le dire si la scène porte un delta, sinon rien', () => {
    setGraph(NODES_B, [{ name: 'Grish', entryId: 'grish' }])
    const first = renderPlay()
    expect(screen.queryByTestId('play-relation')).toBeNull()
    expect(screen.getByTestId('play-relation-untracked')).toHaveTextContent(
      'Aucun PJ possédé dans cette scène : respect et influence non suivis.',
    )
    first.unmount()
    setGraph(NODES, [{ name: 'Grish', entryId: 'grish' }])
    renderPlay()
    expect(screen.queryByTestId('play-relation-untracked')).toBeNull()
  })

  it('flag d’ouverture : ligne de début, « POSÉ · OUVERTURE », condition lue vraie ; décoché : NON POSÉ', () => {
    renderPlay()
    expect(screen.getAllByTestId('play-marker')[0]).toHaveTextContent('DÉBUT DE LA SCÈNE · FLAG MetGrish POSÉ')
    const metGrish = within(rail()).getByText('MetGrish').closest('div') as HTMLElement
    expect(within(metGrish).getByTestId('play-flag-state')).toHaveTextContent('POSÉ · OUVERTURE')
    expect(choices()[2].getAttribute('data-status')).toBe('playable')
    fireEvent.click(within(metGrish).getByRole('checkbox'))
    expect(within(metGrish).getByTestId('play-flag-state')).toHaveTextContent('NON POSÉ')
    expect(choices()[2].getAttribute('data-status')).toBe('locked')
    expect(screen.getAllByTestId('play-marker')[0]).toHaveTextContent(/^DÉBUT DE LA SCÈNE$/)
  })

  it('condition d’entrée non remplie : réplique jouée avec le bandeau ; la case du rail la remplit', () => {
    renderPlay()
    press('2', 'Digit2')
    const current = screen.getByTestId('play-current')
    expect(within(current).getByTestId('play-entry-warning')).toHaveTextContent(
      "▲ CONDITION D'ENTRÉE NON REMPLIE — Allie = true",
    )
    expect(within(current).getByTestId('play-marker')).toHaveTextContent('FLAG SawGarde POSÉ')
    expect(within(current).getByText('Ok.')).toBeInTheDocument()
    const sawGarde = within(rail()).getByText('SawGarde').closest('div') as HTMLElement
    expect(within(sawGarde).getByTestId('play-flag-state')).toHaveTextContent('POSÉ · GARDE')

    press('1', 'Digit1')
    expect(usePlayStore.getState().games.forgeron.steps).toHaveLength(2)
    const past = document.querySelector('[data-play-node="n-garde"]') as HTMLElement
    expect(past).not.toBeNull()
    expect(within(past).getByTestId('play-marker')).toHaveTextContent('FLAG SawGarde POSÉ')
    expect(within(past).getByTestId('play-entry-warning')).toHaveTextContent(
      "▲ CONDITION D'ENTRÉE NON REMPLIE — Allie = true",
    )
    expect(screen.getAllByTestId('play-marker')[0]).toHaveTextContent('DÉBUT DE LA SCÈNE · FLAG MetGrish POSÉ')
  })

  it('trait borné à ±100 : 150 enregistre 100, le champ affiche 100 au départ du focus', async () => {
    renderPlay()
    await waitFor(() => expect(traitInput()).toHaveValue(20))
    fireEvent.change(traitInput(), { target: { value: '150' } })
    expect(usePlayStore.getState().games.forgeron.traits).toEqual({ Empathique: 100 })
    fireEvent.blur(traitInput())
    expect(traitInput()).toHaveValue(100)
  })

  it('aucun trait cité : phrase d’état vide', () => {
    setGraph(NODES)
    renderPlay()
    expect(within(rail()).getByText("Aucune réponse de cette scène n'exige de trait.")).toBeInTheDocument()
  })

  it('traits, bases et flags gardés quand la vue se démonte puis revient', async () => {
    const first = renderPlay()
    await waitFor(() => expect(traitInput()).toHaveValue(20))
    fireEvent.change(traitInput(), { target: { value: '7' } })
    press('2', 'Digit2')
    fireEvent.change(within(screen.getByTestId('play-relation')).getByRole('spinbutton', { name: 'Respect' }), {
      target: { value: '4' },
    })
    first.unmount()
    renderPlay()
    expect(traitInput()).toHaveValue(7)
    expect(within(screen.getByTestId('play-relation')).getByRole('spinbutton', { name: 'Respect' })).toHaveValue(4)
    expect(usePlayStore.getState().games.forgeron.steps).toEqual([{ kind: 'choice', choiceIndex: 1 }])
  })
})

describe('PlayView — parité avec l’aperçu, J/G, téléphone (story 20.24, lot C)', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
    useCommandPaletteStore.getState().close()
    useGraphViewStore.setState({ previewCatalogById: undefined })
    flagCatalog.flags = []
    window.localStorage.clear()
    setGraph()
    setScores({ Raison: 8 }, { Artisanat: 6 })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  const game = () => usePlayStore.getState().games.forgeron

  it('issue imposée ÉCHEC contre une RÉUSSITE calculée : pas forcé, branche Échec', () => {
    renderPlay()
    const issue = screen.getByTestId('play-forced-issue')
    issue.focus()
    fireEvent.change(issue, { target: { value: '1' } })
    expect(document.activeElement).not.toBe(issue)
    press('1', 'Digit1')
    expect(game().steps[0]).toMatchObject({ kind: 'choice', choiceIndex: 0, outcome: 1, forced: true })
    expect(within(screen.getByTestId('play-current')).getByText('J’accepte.')).toBeInTheDocument()
  })

  it('issue imposée égale à la calculée : le pas n’est pas forcé', () => {
    renderPlay()
    fireEvent.change(screen.getByTestId('play-forced-issue'), { target: { value: '2' } })
    press('1', 'Digit1')
    expect(game().steps[0]).toMatchObject({ outcome: 2 })
    expect(game().steps[0]).not.toHaveProperty('forced')
  })

  it('effort : 9 après un coût de 1 ; saisir 5 règle la base à 6 et affiche 5', () => {
    setGraph([
      dialogue('START', { choices: [{ text: 'Pousser.', targetNode: 'n-b', effortCost: 1 }] }),
      dialogue('n-b', { title: 'B', choices: [{ text: 'Encore.', targetNode: 'END', effortCost: 1 }] }),
    ])
    renderPlay()
    press('1', 'Digit1')
    const field = within(screen.getByTestId('play-sim-effort')).getByRole('spinbutton', { name: "Points d'effort" })
    expect(field).toHaveValue(9)
    fireEvent.change(field, { target: { value: '5' } })
    expect(game().effortBase).toBe(6)
    fireEvent.blur(field)
    expect(field).toHaveValue(5)
  })

  it('compteur du catalogue borné : 9 tapé dans [0, 3] enregistre 3', async () => {
    flagCatalog.flags = [{ id: 'Visites', type: 'int', semanticType: 'compteur', minValue: 0, maxValue: 3 }]
    useGraphStore.setState({ dialogueFlagBindings: [{ flagId: 'Visites', type: 'compteur', initialValue: 1 }] })
    renderPlay()
    const field = await waitFor(() =>
      within(screen.getByTestId('play-sim-flags')).getByRole('spinbutton', { name: 'Compteur Visites' }),
    )
    await waitFor(() => expect(field).toHaveAttribute('max', '3'))
    fireEvent.change(field, { target: { value: '9' } })
    expect(game().flagOverrides[0]).toEqual({ Visites: 3 })
    expect(field).toHaveValue(3)
  })

  it('invité : la partie se joue sans demander le catalogue des flags, réservé aux comptes', async () => {
    const { user } = useAuthStore.getState()
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    try {
      renderPlay()
      press('1', 'Digit1')
      expect(await screen.findByTestId('play-current')).toBeInTheDocument()
      expect(listFlags).not.toHaveBeenCalled()
    } finally {
      useAuthStore.setState({ user })
    }
  })

  it('historique : Effacer masque les lignes ; revenir avant l’effacement les rend', () => {
    setGraph([
      dialogue('START', {
        choices: [{ text: 'A.', targetNode: 'n-b', choiceEffects: [{ kind: 'set_bool', flagId: 'Vu', value: true }] }],
      }),
      dialogue('n-b', {
        title: 'B',
        choices: [{ text: 'B.', targetNode: 'n-c', choiceEffects: [{ kind: 'set_bool', flagId: 'Parti', value: true }] }],
      }),
      dialogue('n-c', { title: 'C', choices: [{ text: 'Fin.', targetNode: 'END' }] }),
    ])
    renderPlay()
    press('1', 'Digit1')
    press('1', 'Digit1')
    const history = () => screen.getByTestId('play-sim-history')
    expect(within(history()).getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(within(history()).getByRole('button', { name: 'Effacer' }))
    expect(within(history()).getByText("Aucun effet depuis l'effacement.")).toBeInTheDocument()
    press('Backspace')
    expect(within(history()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('réplique atteignable choisie dans la couverture : la partie suit le plus court chemin, le Script aussi', () => {
    renderPlay()
    expect(screen.getByTestId('play-coverage')).toHaveTextContent('RÉPLIQUES VUES 1 / 8')
    const target = screen.getAllByTestId('play-untested').find((button) => button.textContent === '› RÉUSSITE · RÉPONSE 01')
    expect(target).toBeDefined()
    fireEvent.click(target as HTMLElement)
    // RÉUSSITE est aussi le calcul (8 + 6 contre 12) : pas forcé, scores figés.
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } }])
    expect(useScriptPathStore.getState().paths.forgeron).toEqual([{ choiceIndex: 0, outcome: 2 }])
    expect(within(screen.getByTestId('play-current')).getByText('Oui.')).toBeInTheDocument()
  })

  it('J ouvre « aller à une réplique » ; une réplique jamais atteinte devient le début, R revient à l’ouverture', async () => {
    setGraph([...NODES, dialogue('n-isole', { title: 'Isolé', choices: [{ text: 'Seul.', targetNode: 'END' }] })])
    renderPlay()
    press('j', 'KeyJ')
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'n-isole' } })
    const option = await within(dialog).findByRole('option', { name: /n-isole|Isolé/ })
    fireEvent.click(option)
    expect(game().startNodeId).toBe('n-isole')
    expect(screen.getByText('DÉBUT DE LA PARTIE À ISOLÉ', { exact: false })).toBeInTheDocument()
    expect(within(screen.getByTestId('play-current')).getByText('Seul.')).toBeInTheDocument()
    press('r')
    expect(game().startNodeId).toBeNull()
    expect(screen.getByText('DÉBUT DE LA SCÈNE', { exact: false })).toBeInTheDocument()
  })

  it('G ouvre la réplique en cours dans le graphe', () => {
    renderPlay()
    press('2', 'Digit2')
    press('g', 'KeyG')
    expect(onOpenInGraph).toHaveBeenCalledWith('n-caravane')
  })

  it('aide : J et G en boutons ; le chiffre d’une réponse vide ouvre le Script', () => {
    renderPlay()
    const rail = screen.getByTestId('play-rail')
    expect(within(rail).getByRole('button', { name: 'Aller à une réplique' })).toBeInTheDocument()
    fireEvent.click(within(rail).getByRole('button', { name: 'Ouvrir dans le graphe' }))
    expect(onOpenInGraph).toHaveBeenCalledWith('START')
    press('4', 'Digit4')
    expect(onOpenInScript).toHaveBeenCalledWith('START')
  })

  it('aide : une ligne par touche, la touche puis son action', () => {
    renderPlay()
    const rows = [...screen.getByTestId('play-rail-help').children]
    expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
      ['1–9', 'Choisir'],
      ['ENTRÉE', 'Continuer'],
      ['RETOUR ARRIÈRE', 'Revenir'],
      ['R', 'Rejouer'],
      ['D', 'Replier ce panneau'],
      ['J', 'Aller à une réplique'],
      ['G', 'Ouvrir dans le graphe'],
    ])
  })

  it('visibilité et annonce polie de la réplique atteinte', () => {
    renderPlay()
    expect(screen.getByTestId('play-sim-visibility')).toHaveTextContent('RÉPLIQUES 8 ACCESSIBLES · 0 MASQUÉES')
    press('2', 'Digit2')
    const announcer = screen.getByTestId('play-announcer')
    expect(announcer).toHaveAttribute('aria-live', 'polite')
    expect(announcer).toHaveTextContent('RÉPONSE 2. Caravane, Grish.')
  })

  it('fin : « RÉPONSES TESTÉES n / N » dans le bloc de fin', () => {
    renderPlay()
    press('1', 'Digit1')
    press('2', 'Digit2')
    expect(screen.getByTestId('play-end-coverage')).toHaveTextContent(/RÉPONSES TESTÉES \d+ \/ \d+/)
  })

  it('téléphone : ni rail ni outils de barre, puces et ↶ ↺ de 44 px, choix épinglés en bas', () => {
    const { tools } = renderPlay({ width: 375 })
    expect(screen.queryByTestId('play-rail')).toBeNull()
    expect(tools).toBeEmptyDOMElement()
    const pinned = screen.getByTestId('play-pinned')
    expect(within(pinned).getByText('CHOISIR UNE RÉPONSE · 4')).toBeInTheDocument()
    expect(within(screen.getByTestId('play-scroller')).queryAllByTestId('play-choice')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Rejouer la partie' })).toHaveStyle({ width: '44px', height: '44px' })
    expect(screen.getByRole('button', { name: "Revenir à la réponse précédente" })).toHaveStyle({ height: '44px' })
    press('1', 'Digit1')
    press('2', 'Digit2')
    expect(screen.getByTestId('play-chips')).toHaveTextContent('RESPECT 0')
  })


  it('J derrière une réponse conditionnelle : la case de l’ouverture reste, le chemin y mène', async () => {
    setGraph([
      dialogue('START', {
        choices: [
          { text: 'A.', targetNode: 'END' },
          {
            text: 'Aidé.',
            targetNode: 'n-cible',
            visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'Aide', equals: true }] },
          },
        ],
      }),
      dialogue('n-cible', { title: 'Cible', choices: [{ text: 'Là.', targetNode: 'END' }] }),
    ])
    useGraphStore.setState({ dialogueFlagBindings: [{ flagId: 'Aide', type: 'bool', initialValue: false }] })
    renderPlay()
    fireEvent.click(within(screen.getByTestId('play-rail')).getByRole('checkbox', { name: /Aide/ }))
    press('j', 'KeyJ')
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'n-cible' } })
    fireEvent.click(await within(dialog).findByRole('option', { name: /n-cible|Cible/ }))
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 1 }])
    expect(game().startNodeId).toBeNull()
    expect(within(screen.getByTestId('play-current')).getByText('Là.')).toBeInTheDocument()
  })

  it('J derrière une réponse fermée : la réplique devient le départ de la partie', async () => {
    setGraph([
      dialogue('START', {
        choices: [
          {
            text: 'Aidé.',
            targetNode: 'n-cible',
            visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'Aide', equals: true }] },
          },
        ],
      }),
      dialogue('n-cible', { title: 'Cible', choices: [{ text: 'Là.', targetNode: 'END' }] }),
    ])
    renderPlay()
    press('j', 'KeyJ')
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'n-cible' } })
    fireEvent.click(await within(dialog).findByRole('option', { name: /n-cible|Cible/ }))
    expect(game().steps).toEqual([])
    expect(game().startNodeId).toBe('n-cible')
  })

  it('départ de J supprimé du graphe : la partie repart de l’ouverture, et la vue le dit (20.18 lot C)', () => {
    usePlayStore.getState().jumpTo(SCENE, [{ kind: 'choice', choiceIndex: 0 }], 'n-disparue')
    renderPlay()
    expect(game().startNodeId).toBeNull()
    expect(game().steps).toEqual([])
    expect(screen.getByTestId('play-start-lost')).toHaveTextContent(
      "La réplique choisie comme début de la partie a été supprimée : la partie repart de l'ouverture. Pour partir d'une autre réplique : J.",
    )
    // Le premier choix fait bouger la partie : l'avis a été lu.
    press('2', 'Digit2')
    expect(game().startLost).toBeUndefined()
    expect(screen.queryByTestId('play-start-lost')).toBeNull()
  })

  it('téléphone : départ de J supprimé, l\'avis dit quoi faire sans parler de J (20.18 lot C)', () => {
    usePlayStore.getState().jumpTo(SCENE, [{ kind: 'choice', choiceIndex: 0 }], 'n-disparue')
    renderPlay({ width: 375 })
    expect(screen.getByTestId('play-start-lost')).toHaveTextContent(
      "La réplique choisie comme début de la partie a été supprimée : la partie repart de l'ouverture. Choisir une réponse pour continuer.",
    )
  })

  it('téléphone : les pastilles « FORCER L’ISSUE » font 44 px de haut', () => {
    renderPlay({ width: 375 })
    press('1', 'Digit1')
    expect(screen.getAllByRole('button', { name: /Forcer l'issue/ })[0]).toHaveStyle({ height: '44px' })
  })

  it('entre 768 et 1024 px : outils de la barre, rail et issues à 44 px ; 24 à 30 au-dessus', () => {
    setGraph([
      dialogue('START', {
        consequences: { flag: 'MetGrish' },
        choices: [{ choiceId: 'c-1', text: 'Suturer.', test: 'Raison+Artisanat:12', traitRequirements: [{ trait: 'Empathique', minValue: 0 }] }],
      }),
    ])
    const { tools } = renderPlay({ width: 820 })
    const rail = screen.getByTestId('play-rail')
    const heights = () => [
      ...within(tools).getAllByRole('button'),
      within(rail).getByRole('button', { name: "Replier l'état de la partie" }),
      ...within(rail).getAllByRole('spinbutton'),
      within(rail).getByTestId('play-forced-issue'),
    ].map((control) => control.style.height)
    const minHeights = () => [
      within(rail).getByRole('checkbox').closest('label')!,
      within(rail).getByTestId('play-untested'),
      within(rail).getByRole('button', { name: 'Aller à une réplique' }),
      within(rail).getByRole('button', { name: 'Ouvrir dans le graphe' }),
    ].map((control) => control.style.minHeight)
    expect(new Set([...heights(), ...minHeights()])).toEqual(new Set(['44px']))

    act(() => viewport?.setWidth(1440))
    expect(new Set([...heights(), ...minHeights()])).toEqual(new Set(['28px', '24px']))
  })

  it('réponse verrouillée : atteignable au TAB, sa raison liée', () => {
    renderPlay()
    const locked = within(choices()[2]).getByRole('button')
    expect(locked).toHaveAttribute('tabindex', '0')
    expect(locked).toHaveAttribute('aria-describedby')
  })
})
