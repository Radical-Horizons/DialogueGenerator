/**
 * Story 20.9 lot B : la carte en lentille Technique (board `Graphe`) et le popover « Mécaniques de
 * la réplique ». Rangée d'id, réplique sur 2 lignes sans mise en forme, réponses sur une ligne avec
 * puces « Cond. » et « Effets », pied ENTRÉE / POSE ; le flag posé s'écrit au fil de la saisie.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { TextCardCanvasHiddenContext } from '../components/graph/nodes/textCardCanvasContext'
import { flagCatalogResource } from '../hooks/useFlagCatalog'
import { listFlags } from '../api/flags'

vi.mock('../api/graph', () => ({}))
vi.mock('../api/flags', () => ({ listFlags: vi.fn().mockResolvedValue({ flags: [], total: 0 }) }))
vi.mock('../api/context', () => ({ listCommunities: vi.fn().mockResolvedValue({ communities: [], total: 0 }) }))
vi.mock('../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))
vi.mock('../api/gddContextStale', () => ({
  postGddContentFingerprint: vi.fn().mockResolvedValue({ fingerprint: 'v1:courant' }),
}))

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({ id, type, children, style }: { id?: string; type: string; children?: ReactNode; style?: CSSProperties }) => (
      <i data-testid="handle" data-handle-type={type} data-handle-id={id ?? ''} style={style}>
        {children}
      </i>
    ),
  }
})

const condition = {
  combinator: 'AND',
  items: [{ kind: 'flag_bool', flagId: 'MET_GRISH', equals: true }],
}

const baseData = {
  id: 'START',
  speaker: 'Grish',
  title: 'Ouverture',
  tag: 'acte-1',
  line: '*Il pose le marteau.* Bonjour, voyageur. Que veux-tu ?',
  choices: [
    {
      choiceId: 'c0',
      text: 'Forcer la porte',
      test: 'Force:12',
      respectDelta: 1,
      visibilityConditions: condition,
      choiceEffects: [{ kind: 'set_bool', flagId: 'PORTE_FORCEE', value: true }],
    },
    { choiceId: 'c1', text: 'Partir', targetNode: 'n2' },
  ],
}

function StoreCard({ selected = true }: { selected?: boolean }) {
  const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
  const props = { id: 'START', data, selected } as unknown as ComponentProps<typeof TextCardNode>
  return <TextCardNode {...props} />
}

const renderStoreCard = (hidden = false, selected = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReactFlowProvider>
        <TextCardCanvasHiddenContext.Provider value={hidden}>
          <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
            <StoreCard selected={selected} />
          </div>
        </TextCardCanvasHiddenContext.Provider>
      </ReactFlowProvider>
    </QueryClientProvider>
  )

const setData = (data: Record<string, unknown>) =>
  openScene({
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data }],
    selectedNodeId: 'START',
    selectedNodeIds: ['START'],
    undoStack: [],
    redoStack: [],
  })

const storeData = () => useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data as Record<string, unknown>
const card = () => screen.getByTestId('graph-node-content')
const linePopover = () => screen.queryByRole('dialog', { name: 'Mécaniques de la réplique' })
const choicePopover = () => screen.queryByRole('dialog', { name: 'Mécaniques de la réponse' })
const entry = () => screen.getByRole('button', { name: /^ENTRÉE : / })
const pose = () => screen.getByRole('button', { name: /^POSE : / })
const flagField = () => screen.getByRole('combobox', { name: 'Flag posé' })

describe('TextCardNode — lentille Technique (story 20.9 lot B)', () => {
  // Catalogue des flags vide (mock) : chargé d'avance, il laisse la saisie libre au format Unity (story 20.19).
  beforeAll(async () => {
    await flagCatalogResource.ensureLoaded()
  })
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ canEditDocument: true })
    setData(baseData)
    useGraphViewStore.setState({ zoomTier: 'write', sceneLens: 'technique', mechanicsPopover: null })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('critère : id et tag en mono, réplique sur 2 lignes sans mise en forme, réponses sur une ligne, ENTRÉE et POSE', () => {
    setData({ ...baseData, visibilityConditions: condition, consequences: { flag: 'MET_GRISH' } })
    renderStoreCard()
    expect(card().closest('[data-lens]')).toHaveAttribute('data-lens', 'technique')
    expect(screen.getByTestId('text-card-node-id')).toHaveTextContent('START')
    expect(screen.getByTestId('text-card-tag')).toHaveTextContent('acte-1')
    expect(screen.getByRole('button', { name: /^Condition d'entrée : MET_GRISH/ })).toHaveTextContent('COND.')

    const line = screen.getByTestId('dialogue-line-read')
    expect(line).toHaveStyle({ fontSize: '12.5px', lineHeight: '19px', WebkitLineClamp: '2' })
    expect(line.textContent).toBe('Il pose le marteau. Bonjour, voyageur. Que veux-tu ?')
    expect(line.querySelector('[data-segment="narration"]')).not.toHaveStyle({ fontStyle: 'italic' })

    for (const read of screen.getAllByTestId('dialogue-choice-read')) {
      expect(read).toHaveStyle({ fontSize: '13px', WebkitLineClamp: '1' })
    }
    const footer = screen.getByTestId('text-card-tech-footer')
    expect(within(footer).getByText('ENTRÉE')).toBeInTheDocument()
    expect(entry()).toHaveTextContent('MET_GRISH')
    expect(pose()).toHaveTextContent('MET_GRISH')
    for (const button of [entry(), pose()]) {
      expect(button).toHaveStyle({ height: '24px' })
      expect(button.tabIndex).toBe(-1)
      expect(button).toHaveAttribute('data-chain-stop')
    }
  })

  it('longue réplique : ni « LIRE TOUT » hors sélection, ni molette retenue une fois sélectionnée', () => {
    const longLine = 'Une très longue réplique. '.repeat(93)
    setData({ ...baseData, line: longLine })
    useGraphStore.setState({ selectedNodeId: null, selectedNodeIds: [] })
    const { unmount } = renderStoreCard(false, false)
    expect(screen.getByTestId('dialogue-line-read')).toHaveStyle({ WebkitLineClamp: '2' })
    expect(screen.queryByTestId('text-card-read-all')).toBeNull()
    // Témoin : la même carte en vue texte montre bien le fondu.
    act(() => useGraphViewStore.setState({ sceneLens: 'texte' }))
    expect(screen.getByTestId('text-card-read-all')).toBeInTheDocument()
    unmount()

    useGraphViewStore.setState({ sceneLens: 'technique' })
    setData({ ...baseData, line: longLine })
    renderStoreCard()
    expect(screen.getByTestId('dialogue-line-read').className).not.toContain('nowheel')
  })

  it('pied par défaut : « toujours atteignable » et « — » ; pas de COND.', () => {
    renderStoreCard()
    expect(entry()).toHaveTextContent('toujours atteignable')
    expect(pose()).toHaveTextContent('—')
    expect(screen.queryByRole('button', { name: /^Condition d'entrée/ })).toBeNull()
  })

  it('puces techniques « Cond. » et « Effets » : résumé coupé, texte entier en title, ouvrent la réponse', () => {
    renderStoreCard()
    const labels = screen.getAllByTestId('mechanic-chip').map((c) => c.textContent)
    expect(labels).toEqual(['Test Force:12', 'Respect +1', expect.stringMatching(/^Cond\. /), expect.stringMatching(/^Effets /)])
    const cond = screen.getAllByTestId('mechanic-chip')[2]
    expect(cond.getAttribute('title')).toMatch(/^Condition : .*MET_GRISH/)
    expect(screen.getAllByTestId('mechanic-chip')[3]).toHaveAttribute('title', 'Effets : PORTE_FORCEE = true')
    expect(cond).toHaveStyle({ textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
    fireEvent.click(cond)
    expect(choicePopover()).not.toBeNull()
    expect(within(choicePopover()!).getByRole('button', { name: 'Replier : Condition' })).toBeInTheDocument()
  })

  it('chaîne : locuteur → titre → COND. → réplique → réponses (texte, puces, +, ×) → « + Réponse » → ENTRÉE → POSE', () => {
    setData({ ...baseData, visibilityConditions: condition })
    renderStoreCard()
    const stops = Array.from(card().querySelectorAll('[data-chain-stop]'))
    // Un champ de lecture peut porter l'arrêt lui-même ou le contenir.
    const at = (el: Element) => stops.findIndex((stop) => stop === el || stop.contains(el) || el.contains(stop))
    const cond = screen.getByRole('button', { name: /^Condition d'entrée/ })
    const title = screen.getByTestId('dialogue-title-read')
    const line = screen.getByTestId('dialogue-line-read')
    const firstChoice = screen.getAllByTestId('dialogue-choice-read')[0]
    const addChoice = screen.getByRole('button', { name: /Réponse$/ })
    expect(at(screen.getByTestId('dialogue-speaker-read'))).toBeLessThan(at(title))
    expect(at(title)).toBeLessThan(at(cond))
    expect(at(cond)).toBeLessThan(at(line))
    expect(at(line)).toBeLessThan(at(firstChoice))
    expect(at(screen.getByRole('button', { name: 'Supprimer la réponse 02' }))).toBeLessThan(at(addChoice))
    expect(at(addChoice)).toBeLessThan(at(entry()))
    expect(at(entry())).toBe(stops.length - 2)
    expect(at(pose())).toBe(stops.length - 1)
  })

  it('critère : POSE au clavier, « MET_GRISH » écrit, pied « POSE MET_GRISH », ÉCHAP rend le focus à POSE', () => {
    renderStoreCard()
    pose().focus()
    fireEvent.click(pose())
    const popover = linePopover()!
    expect(popover).toHaveStyle({ width: '380px' })
    expect(within(popover).getByText(/^Mécaniques — réplique, Ouverture$/i)).toBeInTheDocument()
    expect(flagField()).toHaveFocus()
    expect(flagField()).toHaveAttribute('data-store-undo')
    fireEvent.change(flagField(), { target: { value: 'MET_GRISH' } })
    expect(flagField()).toHaveValue('MET_GRISH')
    expect(storeData().consequences).toEqual({ flag: 'MET_GRISH' })
    expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    expect(pose()).toHaveTextContent('MET_GRISH')
    fireEvent.keyDown(flagField(), { key: 'Escape' })
    expect(linePopover()).toBeNull()
    expect(pose()).toHaveFocus()
  })

  it('« 1ER » sur un flag `A` : store inchangé, pied « FLAG INVALIDE — ENREGISTRÉ : A »', () => {
    setData({ ...baseData, consequences: { flag: 'A' } })
    renderStoreCard()
    fireEvent.click(pose())
    fireEvent.change(flagField(), { target: { value: '1ER' } })
    expect(storeData().consequences).toEqual({ flag: 'A' })
    expect(flagField()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('FLAG INVALIDE — ENREGISTRÉ : A')
  })

  it('« MET-» : le pied nomme le flag réellement enregistré, « MET »', () => {
    renderStoreCard()
    fireEvent.click(pose())
    for (const value of ['M', 'ME', 'MET', 'MET-']) fireEvent.change(flagField(), { target: { value } })
    expect(flagField()).toHaveValue('MET-')
    expect(storeData().consequences).toEqual({ flag: 'MET' })
    expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('FLAG INVALIDE — ENREGISTRÉ : MET')
  })

  it('story 20.19 : POSE hors catalogue refusé (pied « FLAG HORS CATALOGUE »), suggestion écrite au clic ; flag du dialogue accepté', async () => {
    const { listFlags } = await import('../api/flags')
    vi.mocked(listFlags).mockResolvedValueOnce({
      total: 1,
      flags: [{ id: 'CADRAN_EMPORTE', label: 'Cadran emporté', type: 'bool', category: 'Item', defaultValue: 'false', tags: [], isFavorite: false }],
    })
    flagCatalogResource.reset()
    await act(async () => {
      await flagCatalogResource.ensureLoaded()
    })
    try {
      useGraphStore.setState({ dialogueFlagBindings: [{ flagId: 'MET_GRISH', type: 'bool', initialValue: false }] })
      renderStoreCard()
      fireEvent.click(pose())
      fireEvent.change(flagField(), { target: { value: 'cadran_emportx' } })
      expect(storeData()).not.toHaveProperty('consequences')
      expect(flagField()).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByRole('alert')).toHaveTextContent(
        "« cadran_emportx » n'est ni au catalogue des flags ni dans les flags de la scène : saisie refusée.",
      )
      expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('FLAG HORS CATALOGUE — ENREGISTRÉ : aucun flag')
      fireEvent.click(screen.getByRole('button', { name: 'CADRAN_EMPORTE' }))
      expect(storeData().consequences).toEqual({ flag: 'CADRAN_EMPORTE' })
      expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
      fireEvent.change(flagField(), { target: { value: 'met_grish' } })
      expect(storeData().consequences).toEqual({ flag: 'MET_GRISH' })
    } finally {
      useGraphStore.setState({ dialogueFlagBindings: [] })
      flagCatalogResource.reset()
      await act(async () => {
        await flagCatalogResource.ensureLoaded()
      })
    }
  })

  it('flag du GDD (`Flag_…`) : posé sous le nom du catalogue ; compteur, flag à états ou nom que le jeu refuse : la raison, rien d’écrit', async () => {
    const flag = (id: string, semanticType: string) => ({ id, label: id, type: 'bool', semanticType })
    vi.mocked(listFlags).mockResolvedValueOnce({
      flags: [
        flag('Flag_porte_ouverte', 'bool'),
        flag('Flag_Épreuve', 'bool'),
        flag('Flag_dette', 'compteur'),
        flag('Flag_humeur_grish', 'enum'),
      ],
      total: 4,
    } as never)
    flagCatalogResource.reset()
    await act(async () => {
      await flagCatalogResource.ensureLoaded()
    })
    try {
      setData({ ...baseData, consequences: { flag: 'MET' } })
      renderStoreCard()
      fireEvent.click(pose())
      const offered = Array.from(linePopover()!.querySelectorAll('datalist option')).map((o) => o.getAttribute('value'))
      expect(offered).toEqual(['Flag_porte_ouverte'])
      for (const [typed, reason] of [
        ['Flag_dette', '« Flag_dette » est un compteur, il faut ici un flag vrai ou faux. Passer par un effet de réponse'],
        ['flag_humeur_grish', '« Flag_humeur_grish » est un flag à états, il faut ici un flag vrai ou faux.'],
        ['Flag_Épreuve', 'Le jeu refuse ici le nom « Flag_Épreuve »'],
      ]) {
        fireEvent.change(flagField(), { target: { value: typed } })
        expect(screen.getByRole('alert')).toHaveTextContent(reason)
        expect(screen.getByTestId('line-mechanics-footer')).toHaveTextContent('FLAG REFUSÉ — NON ENREGISTRÉ')
        expect(storeData().consequences).toEqual({ flag: 'MET' })
      }
      fireEvent.change(flagField(), { target: { value: 'FLAG_PORTE_OUVERTE' } })
      fireEvent.blur(flagField())
      expect(storeData().consequences).toEqual({ flag: 'Flag_porte_ouverte' })
      expect(flagField()).toHaveValue('Flag_porte_ouverte')
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      flagCatalogResource.reset()
      await act(async () => {
        await flagCatalogResource.ensureLoaded()
      })
    }
  })

  it('flag vidé : `consequences` retiré, POSE revient à « — »', () => {
    setData({ ...baseData, consequences: { flag: 'A', description: 'd' } })
    renderStoreCard()
    fireEvent.click(pose())
    fireEvent.change(flagField(), { target: { value: '' } })
    expect(storeData()).not.toHaveProperty('consequences')
    expect(pose()).toHaveTextContent('—')
  })

  it('ENTRÉE : condition d’entrée dépliée ; ajouter une condition l’écrit, COND. apparaît', async () => {
    renderStoreCard()
    fireEvent.click(entry())
    const popover = linePopover()!
    // Sans champ désigné, le focus initial va au popover lui-même.
    expect(popover).toHaveFocus()
    expect(within(popover).getByRole('button', { name: 'Replier : Condition d\'entrée' })).toBeInTheDocument()
    fireEvent.click(await within(popover).findByRole('button', { name: /\+ Condition/i }))
    expect((storeData().visibilityConditions as { items: unknown[] }).items).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Condition d'entrée/ })).toHaveTextContent('COND.')
  })

  it('undo, popover ouvert : la condition et le flag suivent le store, rien ne ressuscite', async () => {
    renderStoreCard()
    fireEvent.click(entry())
    fireEvent.click(await within(linePopover()!).findByRole('button', { name: /\+ Condition/i }))
    expect((storeData().visibilityConditions as { items: unknown[] }).items).toHaveLength(1)
    act(() => useGraphStore.getState().undo())
    expect(storeData()).not.toHaveProperty('visibilityConditions')
    expect(linePopover()).toHaveTextContent('toujours atteignable')
    expect(entry()).toHaveTextContent('toujours atteignable')
    // Une autre écriture après l'undo ne ramène pas la condition défaite.
    fireEvent.change(flagField(), { target: { value: 'A' } })
    expect(storeData().consequences).toEqual({ flag: 'A' })
    expect(storeData()).not.toHaveProperty('visibilityConditions')
    act(() => useGraphStore.getState().undo())

    fireEvent.click(pose())
    expect(linePopover()).not.toBeNull()
    fireEvent.change(flagField(), { target: { value: 'MET_GRISH' } })
    expect(storeData().consequences).toEqual({ flag: 'MET_GRISH' })
    act(() => useGraphStore.getState().undo())
    expect(storeData()).not.toHaveProperty('consequences')
    expect(flagField()).toHaveValue('')
    expect(pose()).toHaveTextContent('—')
  })

  it('un seul popover : ENTRÉE ferme celui d’une réponse ; une puce de réponse ferme celui de la réplique', () => {
    renderStoreCard()
    fireEvent.click(screen.getAllByTestId('mechanic-chip')[0])
    expect(choicePopover()).not.toBeNull()
    fireEvent.click(entry())
    expect(choicePopover()).toBeNull()
    expect(linePopover()).not.toBeNull()
    expect(useGraphViewStore.getState().mechanicsPopover).toMatchObject({ nodeId: 'START', choiceKey: null })
    fireEvent.click(screen.getAllByTestId('mechanic-chip')[0])
    expect(linePopover()).toBeNull()
    expect(choicePopover()).not.toBeNull()
  })

  it('un clic dans la réplique écrit comme en vue texte, champ entier pendant l’écriture', () => {
    renderStoreCard()
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    const field = card().querySelector('textarea')!
    expect(field).toHaveFocus()
    expect(field.value).toBe(baseData.line)
    expect(field.style.webkitLineClamp).toBe('')
  })

  it('invité : vue technique lisible, ENTRÉE et POSE en texte, aucun popover ni catalogue demandé', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
    flagCatalogResource.reset()
    vi.mocked(listFlags).mockClear()
    setData({ ...baseData, consequences: { flag: 'MET_GRISH' } })
    renderStoreCard()
    expect(screen.getByTestId('text-card-node-id')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^POSE/ })).toBeNull()
    expect(screen.getByTestId('line-flag').tagName).toBe('SPAN')
    expect(screen.getByTestId('line-flag')).toHaveTextContent('MET_GRISH')
    expect(listFlags).not.toHaveBeenCalled()
    await act(async () => void (await flagCatalogResource.ensureLoaded()))
  })

  it('paliers « lire » et « situer » : la carte reste en vue texte, le popover ouvert se ferme', () => {
    renderStoreCard()
    fireEvent.click(pose())
    expect(linePopover()).not.toBeNull()
    act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    expect(screen.queryByTestId('text-card-tech-footer')).toBeNull()
    expect(card().closest('[data-lens]')).toHaveAttribute('data-lens', 'texte')
  })

  it('lentille TEXTE : ni rangée d’id, ni pied, puces de lot A seulement', () => {
    useGraphViewStore.setState({ sceneLens: 'texte' })
    renderStoreCard()
    expect(screen.queryByTestId('text-card-tech-ids')).toBeNull()
    expect(screen.queryByTestId('text-card-tech-footer')).toBeNull()
    expect(screen.getAllByTestId('mechanic-chip').map((c) => c.textContent)).toEqual(['Test Force:12', 'Respect +1'])
  })

  it('canvas masqué (vue Script) : la carte reste en vue texte', () => {
    renderStoreCard(true)
    expect(screen.queryByTestId('text-card-tech-footer')).toBeNull()
  })

  it('GDD↑ : empreinte stockée différente de la courante', async () => {
    vi.useFakeTimers()
    try {
      setData({
        ...baseData,
        contextGddContentFingerprint: 'v1:ancien',
        gddContextSelectionsSnapshot: { characters: ['Grish'] },
      })
      renderStoreCard()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400)
      })
      expect(screen.getByTestId('gdd-stale-badge')).toHaveTextContent('GDD↑')
    } finally {
      vi.useRealTimers()
    }
  })
})
