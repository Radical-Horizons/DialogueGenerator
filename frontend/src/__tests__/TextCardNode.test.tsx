/**
 * Stories 20.2, 20.7, 18.5b et 18.6 : carte de 360 px par palier (board `Carte`), un port par
 * réponse, clic qui monte le champ d'écriture (réplique ou réponse) au palier « écrire », carte à
 * valider, entrée sous condition ; ajouter et supprimer une réponse (18.6, lot B) ; locuteur et titre
 * écrits dans l'en-tête (18.7).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { variantKey } from '../store/writeSlot/model'
import { flushSceneDiagnostics } from '../store/sceneDiagnosticsStore'
import { OUTCOME_COLUMN_PX, TEXT_CARD_DRAG_HANDLE_CLASS, TEXT_CARD_WIDTH } from '../utils/textCardLayout'
import { TextCardCanvasHiddenContext } from '../components/graph/nodes/textCardCanvasContext'
import { toastManager } from '../store/toastStore'
import { skillCheckCatalogResource } from '../hooks/useSkillCheckCatalog'
import { TextCardAmbianceProvider } from '../components/graph/nodes/textCardAmbiance'
import { useAppearanceStore } from '../store/appearanceStore'
import { useGddImageStore } from '../store/gddImageStore'
import { DEFAULT_APPEARANCE, type AppearanceAmbiance } from '../utils/appearance'
import { redesignSpeaker, redesignState } from '../theme/redesignTokens'

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

const gddImageApi = vi.hoisted(() => ({
  getGddImageIndex: vi.fn(),
  getGddImageBlob: vi.fn(),
}))
vi.mock('../api/gddImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/gddImages')>()),
  ...gddImageApi,
}))

vi.mock('../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))

// `Handle` exige le contexte d'un nœud React Flow : un témoin suffit pour lire ses ids.
vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({
      id,
      type,
      children,
      isConnectable = true,
      ...rest
    }: {
      id?: string
      type: string
      children?: ReactNode
      isConnectable?: boolean
      style?: CSSProperties
      'aria-label'?: string
      role?: string
    }) => (
      <i
        data-testid="handle"
        data-handle-type={type}
        data-handle-id={id ?? ''}
        data-connectable={isConnectable}
        style={rest.style}
        role={rest.role}
        aria-label={rest['aria-label']}
      >
        {children}
      </i>
    ),
  }
})

const longLine = 'Une très longue réplique. '.repeat(93)
const baseData = {
  id: 'START',
  speaker: 'Grish',
  title: 'Ouverture',
  line: longLine,
  choices: [
    { choiceId: 'c0', text: 'Réponse testée entière', test: 'Raison+Artisanat:12', testSuccessNode: 'n1' },
    { text: 'Réponse simple entière', targetNode: 'n2' },
  ],
}

function renderCard(
  selected = false,
  data: Record<string, unknown> = baseData,
  wrapper: { onClick?: () => void; onDoubleClick?: () => void } = {},
  canvasHidden = false
) {
  const props = { id: 'START', data, selected } as unknown as ComponentProps<typeof TextCardNode>
  // Le `div` tient la place du nœud React Flow, qui sélectionne au clic et focalise au double-clic ;
  // il est l'arrêt de TAB de la carte, où ÉCHAP rend le focus (story 18.9).
  return render(
    <ReactFlowProvider>
      <TextCardCanvasHiddenContext.Provider value={canvasHidden}>
        <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START" {...wrapper}>
          <TextCardNode {...props} />
        </div>
      </TextCardCanvasHiddenContext.Provider>
    </ReactFlowProvider>
  )
}

const readBox = () => screen.getByTestId('dialogue-line-read')

const card = () => screen.getByTestId('graph-node-content')
const cardWrapper = () => card().closest('.react-flow__node') as HTMLElement
const handleIds = () =>
  screen
    .queryAllByTestId('handle')
    .filter((h) => h.dataset.handleType === 'source')
    .map((h) => h.dataset.handleId)
/** Une issue écrite au moins : un port par issue (20.8). */
const OUTCOME_HANDLES = [
  'choice:c0:critical-failure',
  'choice:c0:failure',
  'choice:c0:success',
  'choice:c0:critical-success',
]
const EXPECTED_HANDLES = [...OUTCOME_HANDLES, 'choice:__idx_1']
/** Aux paliers réduits, la réponse testée garde en plus un port d'ensemble, celui qu'on tire. */
const COMPACT_HANDLES = [...OUTCOME_HANDLES, 'choice:c0', 'choice:__idx_1']

describe('TextCardNode (stories 20.2, 20.7)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: baseData }],
      canEditDocument: true,
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('palier écrire : 360 px et la colonne des issues, réplique bornée à 12 lignes avec « LIRE TOUT », réponses entières', () => {
    renderCard()
    // `baseData` porte une réponse testée : 360 + 140 px de colonne d'issues.
    expect(card().style.width).toBe(`${TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX}px`)
    // 12 lignes de 22,72 px (273 px) dans la boîte du champ (8 + 9 px, board `Carte`).
    expect(readBox().style.maxHeight).toBe('290px')
    expect(readBox().style.overflowY).toBe('hidden')
    // Hors sélection, la molette zoome : la lecture ne la retient pas.
    expect(readBox().className).not.toContain('nowheel')
    expect(screen.getByTestId('text-card-line').textContent?.length).toBeGreaterThan(2300)
    expect(screen.getByTestId('text-card-read-all')).toHaveTextContent('▾ LIRE TOUT · CLIC')
    expect(screen.getByTestId('text-card-read-all').style.height).toBe('46px')
    expect(screen.getByText('Réponse testée entière')).toBeInTheDocument()
    expect(screen.getByText('Réponse simple entière')).toBeInTheDocument()
    expect(handleIds()).toEqual(EXPECTED_HANDLES)
  })

  it('réplique courte : ni fondu ni « LIRE TOUT »', () => {
    renderCard(false, { ...baseData, line: 'Bonjour.' })
    expect(screen.queryByTestId('text-card-read-all')).not.toBeInTheDocument()
  })

  it('carte sélectionnée : défilement interne sans fondu, poignée « ⋮⋮ »', () => {
    renderCard(true)
    expect(readBox().style.overflowY).toBe('auto')
    expect(readBox().className).toContain('nowheel')
    expect(screen.queryByTestId('text-card-read-all')).not.toBeInTheDocument()
    expect(screen.getByTestId('text-card-grip')).toHaveTextContent('⋮⋮')
  })

  it('seul l’en-tête porte la poignée de glisser', () => {
    renderCard()
    expect(screen.getByTestId('text-card-header').className).toContain(TEXT_CARD_DRAG_HANDLE_CLASS)
    expect(card().querySelectorAll(`.${TEXT_CARD_DRAG_HANDLE_CLASS}`)).toHaveLength(1)
    expect(screen.queryByTestId('text-card-grip')).not.toBeInTheDocument()
  })

  it('palier lire : la réplique prend toute la place de la carte, au-delà de deux lignes', () => {
    useGraphViewStore.setState({ zoomTier: 'read' })
    renderCard()
    const line = screen.getByTestId('text-card-read-line')
    const lines = Number(line.dataset.lines)
    expect(lines).toBeGreaterThan(2)
    expect(line.style.maxHeight).toBe(`${lines * 30}px`)
  })

  it('palier situer : titre puis première phrase, sur plusieurs lignes', () => {
    useGraphViewStore.setState({ zoomTier: 'situate' })
    renderCard()
    expect(screen.getByText('Ouverture')).toBeInTheDocument()
    const line = screen.getByTestId('text-card-situate-line')
    expect(line).toHaveTextContent(/^Une très longue réplique\. Une très longue réplique\.$/)
    expect(Number(line.dataset.lines)).toBeGreaterThan(1)
  })

  it('palier situer sans titre : le locuteur n’est pas répété sous l’en-tête', () => {
    useGraphViewStore.setState({ zoomTier: 'situate' })
    renderCard(false, { ...baseData, title: undefined })
    expect(screen.getAllByText('Grish')).toHaveLength(1)
    expect(screen.getByTestId('text-card-situate-line')).toHaveTextContent('Une très longue réplique.')
  })

  it.each(['read', 'situate'] as const)('palier %s : mêmes ids de ports', (tier) => {
    useGraphViewStore.setState({ zoomTier: tier })
    renderCard()
    expect(card().dataset.tier).toBe(tier)
    expect(screen.queryByTestId('text-card-line')).not.toBeInTheDocument()
    expect(handleIds()).toEqual(COMPACT_HANDLES)
  })

  describe('issues de test, sorties de la réponse (story 20.8)', () => {
    const tested = (fields: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
      ...baseData,
      choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force:12', ...fields }],
      ...extra,
    })
    const ALL = {
      testCriticalFailureNode: 'n1',
      testFailureNode: 'n2',
      testSuccessNode: 'n3',
      testCriticalSuccessNode: 'n4',
    }
    const rows = () => screen.queryAllByTestId('text-card-outcome')
    const states = () => rows().map((row) => [row.textContent, row.dataset.written])

    beforeEach(() => useWriteSlotStore.getState().reset())

    it('test entièrement écrit : 4 lignes dans l’ordre du board, aucun « À ÉCRIRE »', () => {
      renderCard(false, tested(ALL))
      expect(states()).toEqual([
        ['É. CRIT', 'true'],
        ['ÉCHEC', 'true'],
        ['RÉUSSITE', 'true'],
        ['R. CRIT', 'true'],
      ])
      expect(handleIds()).toEqual(OUTCOME_HANDLES)
      expect(screen.queryByTestId('text-card-to-write')).toBeNull()
    })

    it('réussite seule, une issue à `END`, une vers une carte disparue : 3 « À ÉCRIRE »', () => {
      renderCard(
        false,
        tested(
          { testSuccessNode: 'n3', testCriticalFailureNode: 'END', testFailureNode: 'disparue' },
          { absentTargets: ['disparue'] }
        )
      )
      expect(states()).toEqual([
        ['À ÉCRIREÉ. CRIT', 'false'],
        ['À ÉCRIREÉCHEC', 'false'],
        ['RÉUSSITE', 'true'],
        ['À ÉCRIRER. CRIT', 'false'],
      ])
    })

    it('rien d’écrit : une ligne « 4 ISSUES · À ÉCRIRE » et un seul port', () => {
      renderCard(false, tested({ testFailureNode: 'END' }))
      expect(screen.getByTestId('text-card-outcomes-empty')).toHaveTextContent('4 ISSUES · À ÉCRIRE')
      expect(rows()).toEqual([])
      expect(handleIds()).toEqual(['choice:c0'])
    })

    it('issues en colonne à droite du texte, la première sur la première ligne ; carte élargie seulement avec un test', () => {
      const { unmount } = renderCard(false, {
        ...baseData,
        choices: [{ text: 'Avant', targetNode: 'n2' }, ...tested({ testSuccessNode: 'n3' }).choices],
      })
      expect(card().style.width).toBe(`${TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX}px`)
      const [plainRow, testedRow] = screen.getAllByTestId('text-card-choice')
      // Trois colonnes sur chaque réponse : numéro, texte (largeur d'une carte de 360 px), issues.
      for (const row of [plainRow, testedRow]) {
        expect(row.style.gridTemplateColumns).toBe('22px minmax(0, 1fr) 131px')
        expect(row.style.alignItems).toBe('start')
      }
      // La colonne est une cellule de la rangée, à côté du texte, pas sous lui.
      const column = within(testedRow).getByTestId('text-card-outcome-column')
      expect(column.parentElement).toBe(testedRow)
      const textCell = within(testedRow).getByTestId('text-card-choice-text').parentElement!
      expect(textCell.parentElement).toBe(testedRow)
      expect(textCell.contains(column)).toBe(false)
      expect(column.style.marginTop).toBe('1px')
      expect(within(column).getAllByTestId('text-card-outcome')).toHaveLength(4)
      expect(within(plainRow).queryByTestId('text-card-outcome-column')).toBeNull()
      // La réplique garde sa largeur de lecture : la colonne lui est retirée à droite.
      expect(screen.getByTestId('text-card-line').parentElement!.style.paddingRight).toBe(`${14 + OUTCOME_COLUMN_PX}px`)
      unmount()

      renderCard(false, { ...baseData, choices: [{ text: 'Avant', targetNode: 'n2' }] })
      expect(card().style.width).toBe(`${TEXT_CARD_WIDTH}px`)
      expect(screen.getByTestId('text-card-choice').style.gridTemplateColumns).toBe('22px minmax(0, 1fr)')
      expect(screen.getByTestId('text-card-line').parentElement!.style.paddingRight).toBe('14px')
    })

    it('rien d’écrit : « 4 ISSUES · À ÉCRIRE » aussi dans la colonne de droite', () => {
      renderCard(false, tested())
      const column = screen.getByTestId('text-card-outcome-column')
      expect(within(column).getByTestId('text-card-outcomes-empty')).toHaveTextContent('4 ISSUES · À ÉCRIRE')
      expect(column.parentElement).toBe(screen.getByTestId('text-card-choice'))
    })

    it('test retiré : un seul port, aucune ligne d’issue, même si les champs traînent', () => {
      renderCard(false, tested({ ...ALL, test: undefined }))
      expect(handleIds()).toEqual(['choice:c0'])
      expect(rows()).toEqual([])
    })

    it('« À ÉCRIRE » est un bouton qui ouvre l’emplacement de groupe de la réponse, sans clic de carte (20.11 lot D)', () => {
      const onClick = vi.fn()
      useGraphStore.setState({ documentId: 'forge' })
      renderCard(false, { ...baseData, choices: [{ text: 'Avant', targetNode: 'n2' }, ...tested().choices] }, { onClick })
      const button = screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 02' })
      expect(button.tagName).toBe('BUTTON')
      fireEvent.click(button)
      expect(useWriteSlotStore.getState().graphSlot).toMatchObject({
        dialogueId: 'forge',
        target: { parentNodeId: 'START', choiceIndex: 1, outcome: null },
      })
      expect(onClick).not.toHaveBeenCalled()
    })

    it.each(['write', 'read'] as const)('invité, palier %s : « À ÉCRIRE » en texte seul', (tier) => {
      useGraphViewStore.setState({ zoomTier: tier })
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      renderCard(false, tested())
      expect(screen.getByTestId('text-card-to-write').tagName).toBe('SPAN')
    })

    it('document sans droit d’édition : texte seul', () => {
      useGraphStore.setState({ canEditDocument: false })
      renderCard(false, tested({ testSuccessNode: 'n3' }))
      expect(screen.getAllByTestId('text-card-to-write').map((el) => el.tagName)).toEqual(['SPAN', 'SPAN', 'SPAN'])
    })

    it('réponse sans test vers une carte disparue : port en pointillé, « À ÉCRIRE » au palier lire', () => {
      const data = {
        ...baseData,
        choices: [{ text: 'Perdue', targetNode: 'disparue' }, { text: 'Écrite', targetNode: 'n2' }],
        absentTargets: ['disparue'],
      }
      const borders = () =>
        screen
          .getAllByTestId('handle')
          .filter((h) => h.dataset.handleType === 'source')
          // `border` porte une var() : jsdom ne la décompose pas en longhands.
          .map((h) => h.style.border.split(' ')[1])
      const view = renderCard(false, data)
      expect(borders()).toEqual(['dashed', 'solid'])
      view.unmount()
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderCard(false, data)
      expect(borders()).toEqual(['dashed', 'solid'])
      expect(screen.getAllByTestId('text-card-to-write')).toHaveLength(1)
      expect(screen.getByRole('button', { name: 'Écrire la suite de la réponse 01' })).toBeInTheDocument()
    })

    it('palier lire, test sans issue écrite : le bouton annonce les 4 issues', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderCard(false, tested())
      expect(screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' })).toBeInTheDocument()
    })

    describe.each(['write', 'read', 'situate'] as const)('ports au palier %s', (zoomTier) => {
      const CARDS = {
        réponses: { ...baseData, choices: [...baseData.choices, { text: 'Rien d’écrit', test: 'Force:9' }] },
        'sans réponse': { ...baseData, choices: [] },
        'entrée sous condition': {
          ...baseData,
          visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'F', equals: true }] },
        },
      }
      const connectable = () => screen.getAllByTestId('handle').map((h) => h.dataset.connectable)

      it.each(Object.entries(CARDS))('%s : rien à tirer ni à relier en lecture seule', (_name, data) => {
        useGraphViewStore.setState({ zoomTier })
        const writer = renderCard(false, data)
        expect(connectable()).toContain('true')
        writer.unmount()

        useGraphStore.setState({ canEditDocument: false })
        const reader = renderCard(false, data)
        expect(new Set(connectable())).toEqual(new Set(['false']))
        reader.unmount()

        useGraphStore.setState({ canEditDocument: true })
        useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
        renderCard(false, data)
        expect(new Set(connectable())).toEqual(new Set(['false']))
      })
    })

    it('palier lire : la carte d’arrivée dit son issue, l’accent clair si elle est sélectionnée', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      const data = { ...baseData, incomingOutcomes: ['failure', 'success'] }
      const view = renderCard(false, data)
      const labels = () => screen.getAllByTestId('text-card-incoming-outcome')
      expect(labels().map((el) => el.textContent)).toEqual(['ÉCHEC', 'RÉUSSITE'])
      const resting = labels().map((el) => el.style.color)
      expect(new Set(resting).size).toBe(2)
      // L'en-tête est relevé : la teinte ordinaire de « RÉUSSITE » y tomberait à 4,3:1 en Papier.
      expect(resting[1]).toBe(redesignState.okOnHeader)
      view.unmount()
      renderCard(true, data)
      expect(new Set(labels().map((el) => el.style.color)).size).toBe(1)
    })

    it('palier écrire : l’en-tête ne répète pas l’issue', () => {
      renderCard(false, { ...baseData, incomingOutcomes: ['success'] })
      expect(screen.queryByTestId('text-card-incoming-outcome')).toBeNull()
    })
  })

  it('réplique vide et réponse vide sont signalées ; vide et écrivable, la réplique invite à écrire', () => {
    const data = { ...baseData, line: '', choices: [{ text: '' }] }
    // Le champ lit la réplique dans le store, la carte dans ses données : les deux à jour.
    useGraphStore.setState({ nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data }] })
    renderCard(false, data)
    expect(screen.queryByTestId('text-card-empty-line')).not.toBeInTheDocument()
    expect(readBox()).toHaveTextContent('Écrire la réplique…')
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲ RÉPONSE VIDE')).toBeInTheDocument()
  })

  it('réplique vide en lecture seule : « ▲ RÉPLIQUE VIDE », sans champ', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
    renderCard(false, { ...baseData, line: '' })
    expect(screen.getByTestId('text-card-empty-line')).toHaveTextContent('▲ RÉPLIQUE VIDE')
    expect(screen.queryByTestId('dialogue-line-read')).not.toBeInTheDocument()
  })

  it.each(['   ', '**'])('réponse « %s » : vide à l’affichage, signalée comme telle à chaque palier', (text) => {
    const data = { ...baseData, choices: [{ text }] }
    const { unmount } = renderCard(false, data)
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲ RÉPONSE VIDE')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Réponse 1' })).toBeInTheDocument()
    unmount()

    useGraphViewStore.setState({ zoomTier: 'read' })
    renderCard(false, data)
    expect(screen.getByText('Réponse vide')).toBeInTheDocument()
    expect(screen.getByText('▲')).toBeInTheDocument()
  })

  it('chaque port de réponse porte un nom accessible exposé', () => {
    renderCard()
    expect(screen.getByRole('img', { name: 'Réponse simple entière' })).toBeInTheDocument()
  })

  describe('carte à valider', () => {
    const pending = { ...baseData, status: 'pending', lastGenerationInstructions: 'Plus sec.' }

    it('pied Garder / Régénérer / Rejeter branché sur le store', async () => {
      const acceptNode = vi.fn().mockResolvedValue(undefined)
      const rejectNode = vi.fn().mockResolvedValue(undefined)
      // Rejeter lit le statut dans le store : une réplique validée n'est jamais retirée.
      useGraphStore.setState({
        acceptNode,
        rejectNode,
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: pending }],
      })
      renderCard(false, pending)

      const footer = screen.getByTestId('text-card-pending-actions')
      const buttons = Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)
      expect(buttons).toEqual(['Garder', 'Régénérer', 'Rejeter', 'Consigne'])
      expect((footer.querySelector('button') as HTMLButtonElement).style.height).toBe('26px')

      fireEvent.click(screen.getByRole('button', { name: 'Garder' }))
      await waitFor(() => expect(acceptNode).toHaveBeenCalledWith('START'))
      fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }))
      await waitFor(() => expect(rejectNode).toHaveBeenCalledWith('START'))
    })

    it('Régénérer : le texte courant devient l’option 1 et une variante s’écrit, sans modale (story 20.11 lot C)', async () => {
      const regenerate = vi.fn().mockResolvedValue(true)
      const original = useWriteSlotStore.getState().regenerate
      useWriteSlotStore.setState({ regenerate })
      try {
        const onClick = vi.fn()
        renderCard(false, pending, { onClick })
        fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
        await waitFor(() => expect(regenerate).toHaveBeenCalledWith('START'))
        expect(onClick).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      } finally {
        useWriteSlotStore.setState({ regenerate: original })
      }
    })

    it('Consigne : champ prérempli sous les boutons ; CTRL+↵ régénère avec la saisie, hors du document', async () => {
      const regenerate = vi.fn().mockResolvedValue(true)
      const original = useWriteSlotStore.getState().regenerate
      useWriteSlotStore.setState({ regenerate })
      useGraphStore.setState({
        documentId: 'forge',
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: pending }],
      })
      try {
        renderCard(false, pending)
        expect(screen.queryByTestId('redo-instructions')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Consigne' }))
        const field = screen.getByTestId('redo-instructions') as HTMLInputElement
        expect(field.value).toBe('Plus sec.')
        expect(field).toHaveFocus()
        act(() => useWriteSlotStore.setState({ blocked: { [variantKey('forge', 'START')]: 'Le coût estimé dépasse le budget.' } }))
        expect(screen.getByTestId('redo-refusal')).toHaveTextContent('Le coût estimé dépasse le budget.')
        // Champ et bouton se suivent dans la chaîne de TAB de la carte.
        fireEvent.keyDown(field, { key: 'Tab', shiftKey: true })
        expect(screen.getByRole('button', { name: 'Consigne' })).toHaveFocus()
        fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
        expect(field).toHaveFocus()
        fireEvent.change(field, { target: { value: 'Il hésite.' } })
        expect(useWriteSlotStore.getState().instructions[variantKey('forge', 'START')]).toBe('Il hésite.')
        expect(JSON.stringify(useGraphStore.getState().nodes)).not.toContain('Il hésite.')
        fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
        await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(1))
      } finally {
        useWriteSlotStore.setState({ regenerate: original, instructions: {}, blocked: {} })
      }
    })

    describe('champ « Consigne » ouvert', () => {
      const KEY = variantKey('forge', 'START')
      const typed = () => useWriteSlotStore.getState().instructions[KEY]
      const openField = () => {
        fireEvent.click(screen.getByRole('button', { name: 'Consigne' }))
        return screen.getByTestId('redo-instructions') as HTMLInputElement
      }
      const { acceptNode } = useGraphStore.getState()

      beforeEach(() => {
        useWriteSlotStore.getState().reset()
        useGraphStore.setState({
          documentId: 'forge',
          nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: pending }],
        })
      })
      afterEach(() => {
        useWriteSlotStore.getState().reset()
        useGraphStore.setState({ acceptNode })
      })

      it('Garder le referme : aucune saisie cachée pour « Régénérer »', async () => {
        useGraphStore.setState({ acceptNode: vi.fn().mockResolvedValue(undefined) })
        renderCard(false, pending)
        fireEvent.change(openField(), { target: { value: 'FANTOME' } })
        fireEvent.click(screen.getByRole('button', { name: 'Garder' }))
        await waitFor(() => expect(typed()).toBeUndefined())
      })

      it('ÉCHAP le referme et rend le focus à la carte', () => {
        renderCard(false, pending)
        fireEvent.keyDown(openField(), { key: 'Escape' })
        expect(screen.queryByTestId('redo-instructions')).toBeNull()
        expect(typed()).toBeUndefined()
        expect(cardWrapper()).toHaveFocus()
      })

      it('la carte reste au palier « écrire » tant qu’il a le focus ; la molette n’y zoome pas', () => {
        renderCard(false, pending)
        const field = openField()
        expect(field.closest('.nowheel')).not.toBeNull()
        act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
        expect(card().dataset.tier).toBe('write')
        expect(screen.getByTestId('redo-instructions')).toHaveFocus()
        act(() => field.blur())
        expect(card().dataset.tier).toBe('read')
        expect(typed()).toBe('Plus sec.')
      })

      it('CTRL+↵ : le champ parti avec le job rend le focus à la carte', async () => {
        const original = useWriteSlotStore.getState().regenerate
        useWriteSlotStore.setState({
          regenerate: async () => {
            useWriteSlotStore.getState().closeRedoInstructions('START')
            return true
          },
        })
        try {
          renderCard(false, pending)
          fireEvent.keyDown(openField(), { key: 'Enter', ctrlKey: true })
          await waitFor(() => expect(screen.queryByTestId('redo-instructions')).toBeNull())
          await waitFor(() => expect(cardWrapper()).toHaveFocus())
        } finally {
          useWriteSlotStore.setState({ regenerate: original })
        }
      })
    })

    it('absent sans utilisateur et pour un document en lecture seule', () => {
      useAuthStore.setState({ user: null })
      const { unmount } = renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
      unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphStore.setState({ canEditDocument: false })
      renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
    })

    it('absent pour un invité et pour une carte gardée', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
      const { unmount } = renderCard(false, pending)
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
      unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      renderCard(false, { ...baseData, status: 'accepted' })
      expect(screen.queryByTestId('text-card-pending-actions')).not.toBeInTheDocument()
    })
  })

  it('entrée sous condition : port « ? » et nom accessible en clair', () => {
    renderCard(false, {
      ...baseData,
      visibilityConditions: {
        combinator: 'AND',
        items: [{ kind: 'flag_bool', flagId: 'porte_ouverte', equals: true }],
      },
    })
    const entry = screen.getByRole('img', { name: /^Entrée sous condition : .*porte_ouverte/ })
    expect(entry).toHaveTextContent('?')
    expect(entry.dataset.handleType).toBe('target')
  })

  it('entrée sans condition : port neutre, sans « ? »', () => {
    renderCard()
    const entry = screen
      .getAllByTestId('handle')
      .find((h) => h.dataset.handleType === 'target') as HTMLElement
    expect(entry).not.toHaveTextContent('?')
    expect(entry.getAttribute('aria-label')).toBeNull()
  })

  describe('locuteur et titre dans l’en-tête (story 18.7)', () => {
    const selectOnClick = { onClick: () => useGraphStore.getState().setSelectedNode('START') }
    const speaker = () => screen.getByTestId('dialogue-speaker-read')
    const title = () => screen.getByTestId('dialogue-title-read')
    const input = () => card().querySelector('input') as HTMLInputElement
    const renderWith = (data: Record<string, unknown>, selected = false) => {
      useGraphStore.setState({ nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data }] })
      return renderCard(selected, data, selectOnClick)
    }

    beforeEach(() => {
      useGraphStore.setState({ selectedNodeId: null, selectedNodeIds: [] })
    })

    it.each([
      ['dialogue-speaker', 'Grish', 'speaker'],
      ['dialogue-title', 'Ouverture', 'title'],
    ])('%s : un clic sélectionne la carte et monte le champ, « EN ÉCRITURE »', (prefix, before, key) => {
      renderWith(baseData)
      fireEvent.click(screen.getByTestId(`${prefix}-read`))
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(input()).toHaveFocus()
      expect(input().value).toBe(before)
      expect(screen.getByTestId('text-card-writing')).toHaveTextContent('EN ÉCRITURE')
      fireEvent.change(input(), { target: { value: 'Écrit' } })
      expect(useGraphStore.getState().nodes[0].data).toEqual({ ...baseData, [key]: 'Écrit' })
      fireEvent.keyDown(input(), { key: 'Escape' })
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
    })

    it('en lecture, nom et titre restent dans la zone qui se glisse ; seul le champ ouvert en sort', () => {
      renderWith(baseData)
      const header = screen.getByTestId('text-card-header')
      expect(header).toContainElement(speaker())
      expect(header).toContainElement(title())
      expect(header.querySelector('.nodrag')).toBeNull()
      fireEvent.click(title())
      expect(input().className).toContain('nodrag')
    })

    it('sans titre : « Sans titre » pour qui peut écrire, rien pour un invité', () => {
      const data = { ...baseData, title: undefined }
      const { unmount } = renderWith(data)
      expect(title()).toHaveTextContent('Sans titre')
      fireEvent.click(title())
      expect(input().value).toBe('')
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
      unmount()
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      renderWith(data)
      expect(screen.queryByTestId('dialogue-title-read')).not.toBeInTheDocument()
      expect(screen.getByTestId('text-card-header-text')).toHaveTextContent(/^Grish$/)
    })

    it('le titre ne reprend pas le `displayName` dans la carte', () => {
      renderWith({ ...baseData, title: undefined, displayName: 'Échec critique' })
      expect(title()).toHaveTextContent('Sans titre')
    })

    it('plusieurs cartes sélectionnées : aucun champ', () => {
      useGraphStore.setState({ selectedNodeId: 'START', selectedNodeIds: ['START', 'n1'] })
      renderWith(baseData, true)
      fireEvent.click(title())
      expect(input()).toBeNull()
    })

    it('invité ou sans droit : lecture seule, aucun rôle de bouton', () => {
      useGraphStore.setState({ canEditDocument: false })
      renderWith(baseData)
      for (const read of [speaker(), title()]) {
        expect(read).not.toHaveAttribute('role')
        fireEvent.click(read)
      }
      expect(input()).toBeNull()
    })

    it.each(['read', 'situate'] as const)('palier %s : ni champ ni « Sans titre »', (tier) => {
      useGraphViewStore.setState({ zoomTier: tier })
      renderWith({ ...baseData, title: undefined })
      expect(screen.queryByTestId('dialogue-speaker-read')).not.toBeInTheDocument()
      expect(screen.queryByText('Sans titre')).not.toBeInTheDocument()
      expect(screen.getByTestId('text-card-header')).toHaveTextContent('Grish')
    })

    it('du locuteur au titre : un seul « EN ÉCRITURE », toujours affiché', () => {
      renderWith(baseData)
      fireEvent.click(speaker())
      fireEvent.click(title())
      expect(card().querySelectorAll('input')).toHaveLength(1)
      expect(screen.getAllByTestId('text-card-writing')).toHaveLength(1)
    })
  })

  describe('écrire dans la carte (story 18.5b)', () => {
    // Le nœud React Flow sélectionne au clic, après le gestionnaire du champ (bulle).
    const selectOnClick = { onClick: () => useGraphStore.getState().setSelectedNode('START') }
    const field = () => screen.getByRole('textbox', { name: 'Réplique de Grish' }) as HTMLTextAreaElement

    beforeEach(() => {
      useGraphViewStore.getState().clearNodeEditRequest()
      useGraphStore.setState({ selectedNodeId: null, selectedNodeIds: [] })
    })

    it('un clic dans la réplique d’une carte non sélectionnée : sélection, champ, « EN ÉCRITURE »', () => {
      renderCard(false, baseData, selectOnClick)
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
      fireEvent.click(readBox())
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(field()).toHaveFocus()
      expect(field().value).toBe(longLine)
      expect(field().className).toContain('nowheel')
      expect(field().style.overflowY).toBe('auto')
      expect(screen.getByTestId('text-card-writing')).toHaveTextContent('EN ÉCRITURE')
      // Aucune demande d'édition : le clic a suffi.
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    })

    it('chaque frappe part au store, seule la réplique change', () => {
      renderCard(false, baseData, selectOnClick)
      fireEvent.click(readBox())
      fireEvent.change(field(), { target: { value: 'Nouvelle réplique.' } })
      const data = useGraphStore.getState().nodes[0].data
      expect(data.line).toBe('Nouvelle réplique.')
      expect(data.choices).toEqual(baseData.choices)
    })

    it('plusieurs cartes sélectionnées au clic : seule la carte reste sélectionnée, aucun champ', () => {
      useGraphStore.setState({ selectedNodeId: 'START', selectedNodeIds: ['START', 'n1', 'n2'] })
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(card().querySelector('textarea')).toBeNull()
    })

    it('une autre carte seule sélectionnée : le clic monte le champ', () => {
      useGraphStore.setState({ selectedNodeId: 'n1', selectedNodeIds: ['n1'] })
      renderCard(false, baseData, selectOnClick)
      fireEvent.click(readBox())
      expect(field()).toHaveFocus()
    })

    it.each(['read', 'situate'] as const)('palier %s : la carte se sélectionne, aucun champ', (tier) => {
      useGraphViewStore.setState({ zoomTier: tier })
      renderCard(false, baseData, selectOnClick)
      fireEvent.click(card())
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(card().querySelector('textarea')).toBeNull()
    })

    it('ÉCHAP : texte gardé, focus sur la carte (story 18.9), « EN ÉCRITURE » retiré', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      fireEvent.change(field(), { target: { value: 'Gardé.' } })
      fireEvent.keyDown(field(), { key: 'Escape' })
      expect(card().querySelector('textarea')).toBeNull()
      expect(cardWrapper()).toHaveFocus()
      expect(readBox()).toHaveTextContent('Gardé.')
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
    })

    it('carte à valider en écriture : « EN ÉCRITURE » remplace « À valider »', () => {
      renderCard(true, { ...baseData, status: 'pending' }, selectOnClick)
      expect(screen.getByText('À valider')).toBeInTheDocument()
      fireEvent.click(readBox())
      expect(screen.queryByText('À valider')).not.toBeInTheDocument()
      expect(screen.getByTestId('text-card-writing')).toBeInTheDocument()
    })

    it('le palier change pendant l’écriture : la carte reste au palier « écrire » (story 18.9)', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      fireEvent.change(field(), { target: { value: 'En cours' } })
      act(() => useGraphViewStore.setState({ zoomTier: 'situate' }))
      expect(card()).toHaveAttribute('data-tier', 'write')
      expect(field()).toHaveFocus()
      expect(field().value).toBe('En cours')
      expect(screen.getByTestId('text-card-writing')).toBeInTheDocument()
      // Sortie du champ : la carte rejoint le palier global.
      fireEvent.keyDown(field(), { key: 'Escape' })
      expect(card()).toHaveAttribute('data-tier', 'situate')
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
    })

    it('invité ou document en lecture seule : lecture, aucun champ, aucun curseur texte', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      const { unmount } = renderCard(true, baseData, selectOnClick)
      expect(readBox().style.cursor).toBe('default')
      fireEvent.click(readBox())
      expect(card().querySelector('textarea')).toBeNull()
      unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphStore.setState({ canEditDocument: false })
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      expect(card().querySelector('textarea')).toBeNull()
    })

    it('survol sans champ : filet discret, sans changer la mise en page', () => {
      renderCard()
      const before = readBox().style.padding
      fireEvent.mouseEnter(readBox())
      expect(readBox().style.boxShadow).toContain('inset 0 0 0 1px')
      expect(readBox().style.padding).toBe(before)
      fireEvent.mouseLeave(readBox())
      expect(readBox().style.boxShadow).toBe('')
    })

    it('demande d’édition : la carte passe au palier « écrire » quel que soit le zoom, curseur en fin (story 18.9)', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderCard(true)
      act(() => useGraphViewStore.getState().requestNodeEdit('START'))
      expect(card()).toHaveAttribute('data-tier', 'write')
      expect(field()).toHaveFocus()
      expect(field().selectionStart).toBe(longLine.length)
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      expect(screen.getByTestId('text-card-writing')).toBeInTheDocument()
    })

    it('demande qu’aucun champ ne sert : « écrire » tenu 1 s, puis la carte rend le palier du zoom', () => {
      vi.useFakeTimers()
      try {
        useGraphViewStore.setState({ zoomTier: 'situate' })
        renderCard(true)
        act(() => useGraphViewStore.getState().requestChoiceEdit('START', 'réponse-retirée'))
        expect(card()).toHaveAttribute('data-tier', 'write')
        act(() => vi.advanceTimersByTime(999))
        expect(card()).toHaveAttribute('data-tier', 'write')
        act(() => vi.advanceTimersByTime(1))
        expect(card()).toHaveAttribute('data-tier', 'situate')
        // La même demande, toujours en attente, ne réarme pas le maintien.
        act(() => vi.advanceTimersByTime(3000))
        expect(card()).toHaveAttribute('data-tier', 'situate')
        expect(useGraphViewStore.getState().choiceEditRequest).not.toBeNull()
      } finally {
        act(() => useGraphViewStore.getState().clearChoiceEditRequest())
        vi.useRealTimers()
      }
    })

    it('canvas masqué (vue Script) : la demande reste pour la vue affichée', () => {
      renderCard(true, baseData, {}, true)
      act(() => useGraphViewStore.getState().requestNodeEdit('START'))
      expect(card().querySelector('textarea')).toBeNull()
      expect(useGraphViewStore.getState().nodeEditRequest).toBe('START')
    })

    describe('non-régression (story 18.11)', () => {
      const tenCards = ['START', ...Array.from({ length: 9 }, (_, i) => `n${i + 1}`)]

      it('lasso sur dix cartes pendant l’écriture : champ fermé, focus sur la carte, texte gardé, une seule étape d’undo', () => {
        renderCard(true, baseData, selectOnClick)
        fireEvent.click(readBox())
        fireEvent.change(field(), { target: { value: 'Tapé avant le lasso.' } })
        const undoSteps = useGraphStore.getState().undoStack.length

        act(() => useGraphStore.getState().setSelectedNodes(tenCards))
        expect(card().querySelector('textarea, input')).toBeNull()
        // Comme à la sortie d'un champ (story 18.9) : le focus revient à la carte, pas à la page.
        expect(cardWrapper()).toHaveFocus()
        expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
        expect(useGraphStore.getState().nodes[0].data.line).toBe('Tapé avant le lasso.')
        expect(readBox()).toHaveTextContent('Tapé avant le lasso.')
        expect(useGraphStore.getState().undoStack).toHaveLength(undoSteps)
      })

      it('lasso pendant l’écriture du titre : le champ d’une ligne se ferme aussi', async () => {
        renderCard(true, baseData, selectOnClick)
        fireEvent.click(screen.getByTestId('dialogue-title-read'))
        expect(card().querySelector('input')).toHaveFocus()
        act(() => useGraphStore.getState().setSelectedNodes(tenCards))
        await waitFor(() => expect(card().querySelector('input')).toBeNull())
        expect(cardWrapper()).toHaveFocus()
        expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
      })

      it('demande d’édition pendant une multi-sélection : aucun champ, la demande est consommée', () => {
        useGraphStore.setState({ selectedNodeId: 'START', selectedNodeIds: ['START', 'n1'] })
        renderCard(true)
        act(() => useGraphViewStore.getState().requestNodeEdit('START'))
        expect(card().querySelector('textarea')).toBeNull()
        expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      })

      it('carte à valider retouchée : reste à valider, pied revenu sous le champ, en flux', () => {
        const pending = { ...baseData, status: 'pending' }
        useGraphStore.setState({
          nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: pending }],
        })
        renderCard(true, pending, selectOnClick)
        fireEvent.click(readBox())
        fireEvent.change(field(), { target: { value: 'Retouchée.' } })
        const footerWhileWriting = screen.getByTestId('text-card-pending-actions')
        // Le pied suit le champ dans le flux : jamais par-dessus la zone éditable.
        expect(field().compareDocumentPosition(footerWhileWriting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(footerWhileWriting.style.position).toBe('')
        fireEvent.keyDown(field(), { key: 'Escape' })

        expect(useGraphStore.getState().nodes[0].data).toMatchObject({ line: 'Retouchée.', status: 'pending' })
        expect(card()).toHaveAttribute('data-status', 'pending')
        expect(screen.getByText('À valider')).toBeInTheDocument()
        const footer = screen.getByTestId('text-card-pending-actions')
        expect(Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
          'Garder',
          'Régénérer',
          'Rejeter',
          'Consigne',
        ])
        expect(readBox().compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(footer.style.position).toBe('')
        expect(card().lastElementChild).toBe(footer)
      })
    })
  })

  describe('écrire une réponse dans la carte (story 18.6)', () => {
    const selectOnClick = { onClick: () => useGraphStore.getState().setSelectedNode('START') }
    const choiceReads = () => screen.getAllByTestId('dialogue-choice-read')
    const choiceField = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement
    const storeChoices = () =>
      useGraphStore.getState().nodes[0].data.choices as Array<Record<string, unknown>>

    beforeEach(() => {
      useGraphStore.setState({ selectedNodeId: null, selectedNodeIds: [] })
    })

    it('un clic dans la réponse 02 : carte sélectionnée, champ sur la réponse 02, « EN ÉCRITURE »', () => {
      renderCard(false, baseData, selectOnClick)
      fireEvent.click(choiceReads()[1])
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(choiceField('Réponse 02')).toHaveFocus()
      expect(choiceField('Réponse 02').value).toBe('Réponse simple entière')
      expect(screen.getByTestId('text-card-writing')).toHaveTextContent('EN ÉCRITURE')
      expect(card().querySelectorAll('textarea')).toHaveLength(1)
    })

    it('frappe continue dans la réponse testée : seul son texte change, ports inchangés', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(choiceReads()[0])
      for (const value of ['R', 'Ré', 'Répondre']) {
        fireEvent.change(choiceField('Réponse 01'), { target: { value } })
        expect(storeChoices()[0]).toEqual({ ...baseData.choices[0], text: value })
        expect(storeChoices()[1]).toEqual(baseData.choices[1])
        expect(handleIds()).toEqual(EXPECTED_HANDLES)
      }
      expect(useGraphStore.getState().nodes[0].data.line).toBe(longLine)
    })

    it('vidée puis ÉCHAP : gardée, « ▲ RÉPONSE VIDE » relié au champ', () => {
      // Comme React Flow : la carte reçoit les données du store à chaque écriture.
      function StoreCard() {
        const data = useGraphStore((st) => st.nodes[0].data)
        const props = { id: 'START', data, selected: true } as unknown as ComponentProps<typeof TextCardNode>
        return <TextCardNode {...props} />
      }
      render(
        <ReactFlowProvider>
          <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
            <StoreCard />
          </div>
        </ReactFlowProvider>
      )
      fireEvent.click(choiceReads()[1])
      fireEvent.change(choiceField('Réponse 02'), { target: { value: '' } })
      const warning = screen.getByTestId('text-card-empty-choice')
      expect(warning).toHaveTextContent('▲ RÉPONSE VIDE')
      expect(choiceField('Réponse 02').getAttribute('aria-describedby')?.split(' ')).toContain(warning.id)
      fireEvent.keyDown(choiceField('Réponse 02'), { key: 'Escape' })
      expect(storeChoices()).toHaveLength(2)
      expect(storeChoices()[1]).toEqual({ text: '', targetNode: 'n2' })
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
    })

    it('de la réplique à une réponse : un seul « EN ÉCRITURE », toujours affiché', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      expect(screen.getByTestId('text-card-writing')).toBeInTheDocument()
      fireEvent.click(choiceReads()[0])
      expect(choiceField('Réponse 01')).toHaveFocus()
      expect(screen.getAllByTestId('text-card-writing')).toHaveLength(1)
      expect(card().querySelectorAll('textarea')).toHaveLength(1)
    })

    it('plusieurs cartes sélectionnées au clic : aucun champ', () => {
      useGraphStore.setState({ selectedNodeId: 'START', selectedNodeIds: ['START', 'n1'] })
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(choiceReads()[0])
      expect(card().querySelector('textarea')).toBeNull()
    })

    it.each(['read', 'situate'] as const)('palier %s : aucun champ de réponse', (tier) => {
      useGraphViewStore.setState({ zoomTier: tier })
      renderCard(false, baseData, selectOnClick)
      expect(screen.queryByTestId('dialogue-choice-read')).toBeNull()
    })

    it('invité : réponses lues, aucun champ, aucun rôle de bouton', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      renderCard(true, baseData, selectOnClick)
      choiceReads().forEach((read) => {
        expect(read).not.toHaveAttribute('role')
        fireEvent.click(read)
      })
      expect(card().querySelector('textarea')).toBeNull()
    })
  })

  describe('ajouter et supprimer une réponse dans la carte (story 18.6, lot B)', () => {
    // Comme React Flow : la carte reçoit les données du store à chaque écriture.
    function StoreCard({ selected = true }: { selected?: boolean }) {
      const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
      const props = { id: 'START', data, selected } as unknown as ComponentProps<typeof TextCardNode>
      return <TextCardNode {...props} />
    }
    const renderStoreCard = () =>
      render(
        <ReactFlowProvider>
          <StoreCard />
        </ReactFlowProvider>
      )
    const storeChoices = () =>
      (useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data.choices ?? []) as Array<
        Record<string, unknown>
      >
    const addButton = () => screen.queryByRole('button', { name: '+ Réponse' })
    const removeButton = (num: string) => screen.getByRole('button', { name: `Supprimer la réponse ${num}` })
    const lastToast = () => toastManager.getToasts().at(-1)

    beforeEach(() => {
      toastManager.clear()
      useGraphStore.setState({ selectedNodeId: 'START', selectedNodeIds: ['START'], undoStack: [], redoStack: [] })
    })

    it('« + Réponse » : réponse 03 vide vers END, champ ouvert, « EN ÉCRITURE »', () => {
      renderStoreCard()
      fireEvent.click(addButton()!)
      expect(storeChoices()).toHaveLength(3)
      expect(storeChoices()[2]).toEqual({ choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: '', targetNode: 'END' })
      const field = screen.getByRole('textbox', { name: 'Réponse 03' })
      expect(field).toHaveFocus()
      expect(screen.getByTestId('text-card-writing')).toHaveTextContent('EN ÉCRITURE')
      expect(useGraphViewStore.getState().choiceEditRequest).toBeNull()
      expect(useGraphStore.getState().undoStack).toHaveLength(1)
    })

    it('board `Carte` : 30 px, filet haut, texte à 45 px', () => {
      renderStoreCard()
      const button = addButton()!
      expect(button.style.height).toBe('30px')
      expect(button.style.padding).toBe('0px 14px 0px 45px')
      expect(button.style.borderTop).toContain('1px solid')
    })

    it('2a : sur une réplique « SUITE → », la première réponse prend la suite écrite', () => {
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices: [], nextNode: 'n2' } }],
      })
      renderStoreCard()
      expect(screen.getByText('SUITE →')).toBeInTheDocument()
      fireEvent.click(addButton()!)
      expect(storeChoices()).toEqual([{ choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: '', targetNode: 'n2' }])
      expect(screen.queryByText('SUITE →')).not.toBeInTheDocument()
    })

    it('« SUITE → » : bouton de la chaîne qui relie la suite par son nom', () => {
      useGraphStore.setState({
        nodes: [
          { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices: [] } },
          { id: 'n2', type: 'dialogueNode', position: { x: 500, y: 0 }, data: { id: 'n2', title: 'Le marché', line: 'Combien ?' } },
        ],
      })
      const { unmount } = renderStoreCard()
      const next = screen.getByRole('button', { name: 'Suite de la réplique : à écrire' })
      expect(next).toHaveTextContent('SUITE →')
      expect(next).toHaveAttribute('data-chain-stop')
      expect(next.tabIndex).toBe(-1)
      fireEvent.click(next)
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'marché' } })
      fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
      expect(useGraphStore.getState().nodes[0].data.nextNode).toBe('n2')
      expect(useGraphStore.getState().undoStack).toHaveLength(1)
      unmount()
      // Canvas masqué (vue Script) : le popover ne reste pas ouvert derrière.
      expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    })

    it('invité ou sélection multiple : « SUITE → » se lit, sans bouton', () => {
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices: [] } }],
        selectedNodeIds: ['START', 'n2'],
      })
      const { unmount } = renderStoreCard()
      expect(screen.getByText('SUITE →')).toBeInTheDocument()
      expect(screen.queryByTestId('next-link')).toBeNull()
      unmount()
      useGraphStore.setState({ selectedNodeIds: ['START'], canEditDocument: false })
      renderStoreCard()
      expect(screen.getByText('SUITE →')).toBeInTheDocument()
      expect(screen.queryByTestId('next-link')).toBeNull()
      useGraphStore.setState({ canEditDocument: true })
    })

    it('suppression au survol : bouton de 24 px, toast « Réponse supprimée · Annuler CTRL+Z »', () => {
      renderStoreCard()
      const button = removeButton('01')
      expect(button.style.width).toBe('24px')
      expect(button.style.opacity).toBe('0')
      fireEvent.mouseEnter(screen.getAllByTestId('text-card-choice')[0])
      expect(button.style.opacity).toBe('1')
      fireEvent.click(button)

      expect(storeChoices()).toEqual([baseData.choices[1]])
      expect(lastToast()?.message).toBe('Réponse supprimée')
      expect(lastToast()?.actions?.[0]).toMatchObject({ label: 'Annuler', hint: 'CTRL+Z' })
      // Story 20.18 lot C : 6 s, barre de décompte, comme la suppression d'une réplique.
      expect(lastToast()).toMatchObject({ duration: 6000, countdown: true })

      act(() => lastToast()!.actions![0].action())
      expect(storeChoices()).toEqual(baseData.choices)
    })

    it('le bouton de suppression se montre aussi au focus de la ligne', () => {
      renderStoreCard()
      const row = screen.getAllByTestId('text-card-choice')[1]
      fireEvent.focus(screen.getAllByTestId('dialogue-choice-read')[1])
      expect(removeButton('02').style.opacity).toBe('1')
      fireEvent.blur(screen.getAllByTestId('dialogue-choice-read')[1], { relatedTarget: document.body })
      expect(removeButton('02').style.opacity).toBe('0')
      expect(row).toBeInTheDocument()
    })

    it('deux suppressions : un seul toast, celui de la dernière, qui l’annule seule', () => {
      renderStoreCard()
      fireEvent.click(removeButton('01'))
      fireEvent.click(removeButton('01'))
      expect(storeChoices()).toEqual([])
      expect(toastManager.getToasts().filter((t) => t.message === 'Réponse supprimée')).toHaveLength(1)
      act(() => lastToast()!.actions![0].action())
      expect(storeChoices()).toEqual([baseData.choices[1]])
    })

    it('suppression au clavier : le focus passe à « + Réponse », pas à la page', () => {
      renderStoreCard()
      const button = removeButton('01')
      act(() => button.focus())
      expect(button).toHaveFocus()
      fireEvent.click(button)
      expect(storeChoices()).toEqual([baseData.choices[1]])
      expect(addButton()).toHaveFocus()
    })

    it('« Annuler » ne défait rien si une frappe a suivi la suppression', () => {
      renderStoreCard()
      fireEvent.click(removeButton('01'))
      act(() => useGraphStore.getState().updateNode('START', { data: { ...useGraphStore.getState().nodes[0].data, line: 'Autre' } }))
      act(() => lastToast()!.actions![0].action())
      expect(storeChoices()).toEqual([baseData.choices[1]])
      expect(useGraphStore.getState().nodes[0].data.line).toBe('Autre')
    })

    it('3a : la dernière réponse se supprime, la carte redevient « SUITE → » en pointillé', () => {
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices: [baseData.choices[1]] } }],
      })
      renderStoreCard()
      fireEvent.click(removeButton('01'))
      expect(storeChoices()).toEqual([])
      expect(screen.getByText('SUITE →')).toBeInTheDocument()
      expect(lastToast()?.message).toBe('Réponse supprimée')
      expect(addButton()).toBeInTheDocument()
    })

    it('au maximum du schéma (8), « + Réponse » disparaît', () => {
      const eight = Array.from({ length: 8 }, (_, i) => ({ choiceId: `choice_START_${i}`, text: `R${i}`, targetNode: 'END' }))
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices: eight } }],
      })
      renderStoreCard()
      expect(addButton()).not.toBeInTheDocument()
    })

    it('multi-sélection, invité, palier « lire » : aucun des deux gestes', () => {
      useGraphStore.setState({ selectedNodeIds: ['START', 'n1'] })
      const { unmount } = renderStoreCard()
      expect(addButton()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Supprimer la réponse/ })).not.toBeInTheDocument()
      unmount()

      useGraphStore.setState({ selectedNodeIds: ['START'] })
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      const guest = renderStoreCard()
      expect(addButton()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Supprimer la réponse/ })).not.toBeInTheDocument()
      guest.unmount()

      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderStoreCard()
      expect(addButton()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Supprimer la réponse/ })).not.toBeInTheDocument()
    })
  })

  describe('fin voulue et issue seule (story 20.8 lot B)', () => {
    function StoreCard() {
      const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
      const props = { id: 'START', data, selected: true } as unknown as ComponentProps<typeof TextCardNode>
      return <TextCardNode {...props} />
    }
    const renderStoreCard = () =>
      render(
        <ReactFlowProvider>
          <StoreCard />
        </ReactFlowProvider>
      )
    const storeChoice = (index: number) =>
      (useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data.choices as Array<Record<string, unknown>>)[
        index
      ]
    const setChoices = (choices: Array<Record<string, unknown>>) =>
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices } }],
        selectedNodeId: 'START',
        selectedNodeIds: ['START'],
        undoStack: [],
        redoStack: [],
      })
    const endButton = (num: string) => screen.queryByRole('button', { name: `Terminer la scène sur la réponse ${num}` })

    beforeEach(() => useWriteSlotStore.getState().reset())

    it('« ■ Fin » : seulement sur une réponse sans test ni suite ; pose la fin en une étape d’undo', () => {
      setChoices([
        { choiceId: 'c0', text: 'Partir', targetNode: 'END' },
        { choiceId: 'c1', text: 'Forcer', test: 'Force:12' },
        { choiceId: 'c2', text: 'Suivre', targetNode: 'n2' },
      ])
      useGraphStore.setState({
        nodes: [
          ...useGraphStore.getState().nodes,
          { id: 'n2', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'n2', line: 'x' } },
        ],
      })
      renderStoreCard()
      expect(endButton('02')).toBeNull()
      expect(endButton('03')).toBeNull()
      fireEvent.click(endButton('01')!)
      expect(storeChoice(0)).toMatchObject({ intendedEnd: true, targetNode: 'END' })
      expect(useGraphStore.getState().undoStack).toHaveLength(1)
      expect(screen.getByTestId('intended-end-chip')).toHaveTextContent('■ FIN')
      expect(endButton('01')).toBeNull()
    })

    it('« ■ FIN » : pas de port de suite ; un clic sur la puce retire la fin', () => {
      setChoices([{ choiceId: 'c0', text: 'Partir', targetNode: 'END', intendedEnd: true }])
      renderStoreCard()
      const port = screen.getAllByTestId('handle').find((h) => h.dataset.handleId === 'choice:c0')!
      expect(port.dataset.connectable).toBe('false')
      expect(port.style.opacity).toBe('0')
      fireEvent.click(screen.getByRole('button', { name: 'Retirer la fin de la réponse 01' }))
      expect(storeChoice(0).intendedEnd).toBeUndefined()
      expect(storeChoice(0).targetNode).toBe('END')
    })

    it('invité : la puce se lit, rien ne se pose ni ne se retire', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      setChoices([
        { choiceId: 'c0', text: 'Partir', targetNode: 'END', intendedEnd: true },
        { choiceId: 'c1', text: 'Rester', targetNode: 'END' },
      ])
      renderStoreCard()
      expect(screen.getByTestId('intended-end-chip').tagName).toBe('SPAN')
      expect(screen.queryByRole('button', { name: /fin/i })).toBeNull()
    })

    it('palier lire : « ■ FIN » à la place de « À ÉCRIRE »', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      setChoices([{ choiceId: 'c0', text: 'Partir', targetNode: 'END', intendedEnd: true }])
      renderStoreCard()
      expect(screen.getByTestId('text-card-read-intended-end')).toHaveTextContent('■ FIN')
      expect(screen.queryByTestId('text-card-to-write')).toBeNull()
    })

    it('« À ÉCRIRE » d’une ligne d’issue ouvre l’emplacement de cette issue seule (20.11 lot B)', () => {
      useGraphStore.setState({ documentId: 'forge' })
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12', testSuccessNode: 'n3' }])
      renderStoreCard()
      fireEvent.click(screen.getByRole('button', { name: 'Écrire l’issue Échec de la réponse 01' }))
      expect(useWriteSlotStore.getState().graphSlot).toEqual({
        dialogueId: 'forge',
        target: { parentNodeId: 'START', choiceIndex: 0, outcome: 'failure', speaker: baseData.speaker },
      })
      expect(screen.getByTestId('card-write-slot')).toHaveTextContent('ÉCHEC · RÉP. 01')
      act(() => useWriteSlotStore.getState().reset())
    })

    it('« 4 ISSUES · À ÉCRIRE » ouvre l’emplacement de groupe de toutes les issues vides', () => {
      useGraphStore.setState({ documentId: 'forge' })
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      renderStoreCard()
      fireEvent.click(screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' }))
      expect(useWriteSlotStore.getState().graphSlot?.target).toMatchObject({ choiceIndex: 0, outcome: null })
      expect(screen.getByTestId('card-write-slot')).toHaveTextContent('4 ISSUES · RÉP. 01')
      act(() => useWriteSlotStore.getState().reset())
    })
  })

  describe('clavier : widget composite et chaîne de champs (story 18.9)', () => {
    const chainData = {
      id: 'START',
      speaker: 'Grish',
      title: 'Ouverture',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'c0', text: 'Un' },
        { choiceId: 'c1', text: 'Deux' },
      ],
    }
    const selectOnClick = { onClick: () => useGraphStore.getState().setSelectedNode('START') }
    const renderChain = () => {
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: chainData }],
        selectedNodeId: 'START',
        selectedNodeIds: ['START'],
      })
      return renderCard(true, chainData, selectOnClick)
    }
    const focused = () => document.activeElement as HTMLElement
    const tab = (shiftKey = false) => fireEvent.keyDown(focused(), { key: 'Tab', shiftKey })
    const openedValue = () => (focused() as HTMLInputElement | HTMLTextAreaElement).value
    const caretAtEnd = () => {
      const field = focused() as HTMLInputElement | HTMLTextAreaElement
      expect(field.selectionStart).toBe(field.value.length)
      expect(field.selectionEnd).toBe(field.value.length)
    }

    it('un seul arrêt de TAB : lectures et boutons de la carte en `tabIndex=-1`, toujours cliquables', () => {
      renderChain()
      expect(cardWrapper().tabIndex).toBe(0)
      const reads = [
        screen.getByTestId('dialogue-speaker-read'),
        screen.getByTestId('dialogue-title-read'),
        readBox(),
        ...screen.getAllByTestId('dialogue-choice-read'),
      ]
      for (const read of reads) expect(read.tabIndex).toBe(-1)
      const buttons = card().querySelectorAll('button')
      expect(buttons.length).toBeGreaterThan(0)
      for (const button of buttons) expect(button.tabIndex).toBe(-1)
      fireEvent.click(screen.getByTestId('dialogue-title-read'))
      expect(card().querySelector('input')).toHaveFocus()
    })

    it('« À ÉCRIRE », « Garder », « Régénérer », « Rejeter » : hors de l’ordre de TAB, mais arrêts de la chaîne', () => {
      renderCard(false, { ...baseData, status: 'pending' })
      const buttons = [
        ...screen.getAllByTestId('text-card-to-write'),
        ...['Garder', 'Régénérer', 'Rejeter', 'Consigne'].map((name) => screen.getByRole('button', { name })),
      ]
      expect(buttons.length).toBeGreaterThan(3)
      for (const button of buttons) {
        expect(button.tagName).toBe('BUTTON')
        expect(button.tabIndex).toBe(-1)
        expect(button).toHaveAttribute('data-chain-stop')
      }
    })

    it('TAB : locuteur → titre → réplique → réponse 1, « + » mécanique, ×, ■ Fin → réponse 2… → « + Réponse », puis la carte suivante', () => {
      renderChain()
      const speaker = screen.getByTestId('dialogue-speaker-read')
      speaker.focus()
      fireEvent.keyDown(speaker, { key: ' ' })
      expect(focused()).toHaveAccessibleName('Locuteur')
      expect(openedValue()).toBe('Grish')
      caretAtEnd()

      expect(tab()).toBe(false)
      expect(openedValue()).toBe('Ouverture')
      caretAtEnd()
      expect(card().querySelectorAll('input, textarea')).toHaveLength(1)

      tab()
      expect(focused()).toHaveAccessibleName('Réplique de Grish')
      expect(openedValue()).toBe('Bonjour.')
      caretAtEnd()

      tab()
      expect(focused()).toHaveAccessibleName('Réponse 01')
      caretAtEnd()
      tab()
      expect(focused()).toHaveAccessibleName('Ajouter une mécanique')
      tab()
      expect(focused()).toHaveAccessibleName('Supprimer la réponse 01')
      tab()
      expect(focused()).toHaveAccessibleName('Terminer la scène sur la réponse 01')
      tab()
      expect(focused()).toHaveAccessibleName('Réponse 02')
      expect(openedValue()).toBe('Deux')
      tab()
      tab()
      tab()
      tab()
      expect(focused()).toHaveTextContent('+ Réponse')
      // Pas de piège ; sans canvas (aucune instance React Flow), le TAB natif s'applique.
      expect(tab()).toBe(true)
    })

    it('TAB après « + Réponse » : carte suivante dans l’ordre du flux, pas celle du DOM ; la carte reste sélectionnée (lot B)', () => {
      const other = (id: string) => {
        const element = document.createElement('div')
        element.className = 'react-flow__node dg-text-card'
        element.tabIndex = 0
        element.setAttribute('data-id', id)
        document.body.appendChild(element)
        return element
      }
      // Dans le DOM, « node-far » vient avant « node-next » ; dans le flux, c'est l'inverse.
      const far = other('node-far')
      const next = other('node-next')
      const card = (id: string, y: number) => ({ id, className: 'dg-text-card', position: { x: 0, y } })
      useGraphViewStore.getState().registerReactFlowInstance({
        getNodes: () => [card('START', 0), card('node-far', 500), card('node-next', 100)],
        getEdges: () => [
          { id: 'e1', source: 'START', target: 'node-next' },
          { id: 'e2', source: 'node-next', target: 'node-far' },
        ],
        getNode: () => undefined,
        getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
        setCenter: vi.fn(),
      } as never)
      try {
        renderChain()
        const add = screen.getByTestId('text-card-add-choice')
        add.focus()
        expect(tab()).toBe(false)
        expect(next).toHaveFocus()
        expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      } finally {
        useGraphViewStore.getState().registerReactFlowInstance(null)
        far.remove()
        next.remove()
      }
    })

    it('MAJ+TAB : remonte la chaîne, et avant le locuteur revient à la carte', () => {
      renderChain()
      fireEvent.click(readBox())
      tab(true)
      expect(openedValue()).toBe('Ouverture')
      tab(true)
      expect(openedValue()).toBe('Grish')
      expect(tab(true)).toBe(false)
      expect(cardWrapper()).toHaveFocus()
      expect(card().querySelector('input, textarea')).toBeNull()
    })

    it('ÉCHAP dans le titre ouvert : focus sur la carte, titre gardé, carte toujours sélectionnée', () => {
      renderChain()
      fireEvent.click(screen.getByTestId('dialogue-title-read'))
      fireEvent.change(focused(), { target: { value: 'Nouveau titre' } })
      fireEvent.keyDown(focused(), { key: 'Escape' })
      expect(cardWrapper()).toHaveFocus()
      expect(card().querySelector('input')).toBeNull()
      expect(useGraphStore.getState().nodes[0].data.title).toBe('Nouveau titre')
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
    })

    it('ÉCHAP sur un bouton de la chaîne : focus sur la carte', () => {
      renderChain()
      fireEvent.click(screen.getAllByTestId('dialogue-choice-read')[0])
      tab()
      tab()
      expect(focused()).toHaveAccessibleName('Supprimer la réponse 01')
      fireEvent.keyDown(focused(), { key: 'Escape' })
      expect(cardWrapper()).toHaveFocus()
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
    })

    it('ENTRÉE : retour à la ligne dans la réplique, sortie vers la carte depuis le locuteur', () => {
      renderChain()
      fireEvent.click(readBox())
      expect(fireEvent.keyDown(focused(), { key: 'Enter' })).toBe(true)
      expect(focused()).toHaveAccessibleName('Réplique de Grish')
      fireEvent.click(screen.getByTestId('dialogue-speaker-read'))
      fireEvent.keyDown(focused(), { key: 'Enter' })
      expect(cardWrapper()).toHaveFocus()
      expect(card().querySelector('input')).toBeNull()
    })

    it('ESPACE sur une lecture focalisée ouvre le champ, curseur en fin (reliquat de 18.7)', () => {
      renderChain()
      readBox().focus()
      fireEvent.keyDown(readBox(), { key: ' ' })
      expect(focused()).toHaveAccessibleName('Réplique de Grish')
      caretAtEnd()
    })

    it('anneau de focus : champ ouvert au clavier seulement, jamais au clic', () => {
      renderChain()
      fireEvent.mouseDown(readBox())
      fireEvent.click(readBox())
      expect(focused()).not.toHaveAttribute('data-focus-ring')
      fireEvent.keyDown(focused(), { key: 'Escape' })
      fireEvent.keyDown(cardWrapper(), { key: 'Tab' })
      readBox().focus()
      fireEvent.keyDown(readBox(), { key: 'Enter' })
      expect(focused()).toHaveAttribute('data-focus-ring')
      expect(focused().className).toContain('dg-in-situ-field')
    })

    it('sur un bouton de la carte, ENTRÉE, ESPACE, RETOUR ARRIÈRE et SUPPR ne remontent pas au nœud React Flow', () => {
      const onNodeKeyDown = vi.fn()
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: chainData }],
        selectedNodeId: 'START',
        selectedNodeIds: ['START'],
      })
      renderCard(true, chainData, { ...selectOnClick, onKeyDown: onNodeKeyDown } as never)
      const add = screen.getByTestId('text-card-add-choice')
      for (const key of ['Enter', ' ', 'Backspace', 'Delete']) fireEvent.keyDown(add, { key })
      expect(onNodeKeyDown).not.toHaveBeenCalled()
      fireEvent.keyDown(add, { key: 'ArrowLeft' })
      expect(onNodeKeyDown).toHaveBeenCalledTimes(1)
    })

    it('invité : aucun arrêt de chaîne dans la carte', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      renderChain()
      expect(card().querySelectorAll('[data-chain-stop]')).toHaveLength(0)
    })
  })

  describe('puces et popover « Mécaniques de la réponse » (story 20.9 lot A)', () => {
    function StoreCard() {
      const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
      const props = { id: 'START', data, selected: true } as unknown as ComponentProps<typeof TextCardNode>
      return <TextCardNode {...props} />
    }
    const renderStoreCard = (hidden = false) =>
      render(
        <ReactFlowProvider>
          <TextCardCanvasHiddenContext.Provider value={hidden}>
            <StoreCard />
          </TextCardCanvasHiddenContext.Provider>
        </ReactFlowProvider>
      )
    const setChoices = (choices: Array<Record<string, unknown>>) =>
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, choices } }],
        selectedNodeId: 'START',
        selectedNodeIds: ['START'],
        undoStack: [],
        redoStack: [],
      })
    const storeChoice = (index: number) =>
      (useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data.choices as Array<Record<string, unknown>>)[
        index
      ]
    const popover = () => screen.queryByRole('dialog', { name: 'Mécaniques de la réponse' })

    beforeEach(() => useGraphViewStore.setState({ mechanicsPopover: null }))

    it('puces et « + » : boutons de 24 px, hors TAB du canvas, arrêts de chaîne entre le texte et ×', () => {
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12', respectDelta: 1 }])
      renderStoreCard()
      const chips = screen.getAllByTestId('mechanic-chip')
      const add = screen.getByRole('button', { name: 'Ajouter une mécanique' })
      for (const button of [...chips, add]) {
        expect(button.tagName).toBe('BUTTON')
        expect(button.tabIndex).toBe(-1)
        expect(button).toHaveAttribute('data-chain-stop')
        expect(button.className).toContain('nodrag')
      }
      expect(chips.map((c) => c.textContent)).toEqual(['Test Force:12', 'Respect +1'])
      const stops = Array.from(card().querySelectorAll('[data-chain-stop]'))
      const remove = screen.getByRole('button', { name: 'Supprimer la réponse 01' })
      expect(stops.indexOf(add)).toBeLessThan(stops.indexOf(remove))
      expect(stops.indexOf(chips[0])).toBeLessThan(stops.indexOf(add))
    })

    it('critère : « + », test posé, ÉCHAP → 4 issues à écrire, focus sur « + », test dans la réponse', async () => {
      // Catalogue des compétences chargé d'avance (cache de module) : sans lui, la saisie attend son arrivée (story 20.19).
      await act(async () => {
        await skillCheckCatalogResource.ensureLoaded()
      })
      setChoices([{ choiceId: 'c0', text: 'Forcer' }])
      renderStoreCard()
      const add = screen.getByRole('button', { name: 'Ajouter une mécanique' })
      fireEvent.click(add)
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter : Test' }))
      fireEvent.change(screen.getByLabelText('Caractéristique'), { target: { value: 'Raison' } })
      fireEvent.change(screen.getByLabelText('Compétence'), { target: { value: 'Artisanat' } })
      fireEvent.change(screen.getByLabelText('Difficulté'), { target: { value: '12' } })
      fireEvent.keyDown(screen.getByLabelText('Difficulté'), { key: 'Escape' })
      expect(popover()).toBeNull()
      expect(add).toHaveFocus()
      expect(storeChoice(0).test).toBe('Raison+Artisanat:12')
      expect(screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' })).toBeInTheDocument()
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
    })

    it('un clic dans le popover ne remonte pas à la carte', () => {
      const onClick = vi.fn()
      setChoices([{ choiceId: 'c0', text: 'Forcer', respectDelta: 1 }])
      render(
        <ReactFlowProvider>
          <div onClick={onClick}>
            <StoreCard />
          </div>
        </ReactFlowProvider>
      )
      fireEvent.click(screen.getByTestId('mechanic-chip'))
      onClick.mockClear()
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter : Influence' }))
      expect(onClick).not.toHaveBeenCalled()
    })

    it('« ■ FIN » : un clic retire la fin, sans ouvrir le popover', () => {
      setChoices([{ choiceId: 'c0', text: 'Partir', targetNode: 'END', intendedEnd: true }])
      renderStoreCard()
      fireEvent.click(screen.getByRole('button', { name: 'Retirer la fin de la réponse 01' }))
      expect(storeChoice(0).intendedEnd).toBeUndefined()
      expect(popover()).toBeNull()
    })

    it('réponse vide : pas de « + » ; canvas masqué : le popover ouvert de la carte se ferme', () => {
      setChoices([
        { choiceId: 'c0', text: '' },
        { choiceId: 'c1', text: 'Partir', respectDelta: 2 },
      ])
      const { rerender } = renderStoreCard()
      expect(screen.getAllByRole('button', { name: 'Ajouter une mécanique' })).toHaveLength(1)
      fireEvent.click(screen.getByTestId('mechanic-chip'))
      expect(popover()).not.toBeNull()
      rerender(
        <ReactFlowProvider>
          <TextCardCanvasHiddenContext.Provider value={true}>
            <StoreCard />
          </TextCardCanvasHiddenContext.Provider>
        </ReactFlowProvider>
      )
      expect(popover()).toBeNull()
      expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    })

    it('palier « lire » : la carte n’a plus de rangée de puces, le popover se ferme', () => {
      setChoices([{ choiceId: 'c0', text: 'Partir', respectDelta: 2 }])
      renderStoreCard()
      fireEvent.click(screen.getByTestId('mechanic-chip'))
      expect(popover()).not.toBeNull()
      act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
      expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    })

    it('invité : puces en texte, ni « + » ni popover', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      renderStoreCard()
      expect(screen.getByTestId('mechanic-chip').tagName).toBe('SPAN')
      expect(screen.queryByRole('button', { name: 'Ajouter une mécanique' })).toBeNull()
    })
  })
})

describe('TextCardNode — marques des diagnostics (story 20.14)', () => {
  const data = {
    id: 'START',
    speaker: 'Grish',
    title: 'Ouverture',
    line: 'Ah.',
    choices: [
      { choiceId: 'c-reliee', text: '', targetNode: 'n-b' },
      { choiceId: 'c-ok', text: 'Partir.', targetNode: 'END' },
    ],
  }

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data }],
      document: { nodes: [data, { id: 'n-b', title: 'Réussite', line: 'Bien.' }] } as never,
    })
    act(() => flushSceneDiagnostics())
  })

  it('réponse vide reliée : point rouge et « VIDE MAIS RELIÉE » à la place de « ▲ RÉPONSE VIDE », sans sous-ligne ni bouton (hauteur estimée inchangée)', () => {
    renderCard(true, data)
    expect(screen.queryByTestId('text-card-empty-choice')).toBeNull()
    expect(screen.getByTestId('diagnostic-meta')).toHaveTextContent('VIDE MAIS RELIÉE')
    expect(screen.getAllByTestId('diagnostic-meta')).toHaveLength(1)
    expect(screen.queryByTestId('diagnostic-sub')).toBeNull()
    expect(screen.queryByRole('button', { name: /Écrire la réponse|Délier/ })).toBeNull()
  })

  it('réplique vide en erreur : « RÉPLIQUE VIDE » en rouge avec le point (invité)', () => {
    const emptyLine = { ...data, line: '' }
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: emptyLine }],
      document: { nodes: [emptyLine, { id: 'n-b', title: 'Réussite', line: 'Bien.' }] } as never,
    })
    act(() => flushSceneDiagnostics())
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    renderCard(true, emptyLine)
    const mark = screen.getByTestId('text-card-empty-line')
    expect(mark).toHaveTextContent('RÉPLIQUE VIDE')
    expect(mark).not.toHaveTextContent('▲')
    expect(within(mark).getByTestId('diagnostic-meta')).toHaveAttribute('data-diagnostic', 'empty-line')
  })
})

describe('TextCardNode — « Pourquoi ? » au pied de la carte (story 20.21)', () => {
  beforeEach(async () => {
    const { useDiscussionStore } = await import('../store/discussionStore')
    const { useDrawerStore } = await import('../store/drawerStore')
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: baseData }],
      canEditDocument: true,
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never, isAuthenticated: true })
    useDiscussionStore.getState().reset('forgeron')
    useDiscussionStore.setState({ generated: new Set(['START']) })
    useDrawerStore.getState().setAllowed('discussion', true)
  })

  it('palier écrire : dans la rangée de « + Réponse », hors chaîne de TAB, sans glisser', () => {
    renderCard()
    const why = screen.getByTestId('why-button')
    expect(why).toHaveAttribute('tabindex', '-1')
    expect(why.className).toContain('nodrag')
    expect(why.parentElement?.parentElement).toContainElement(screen.getByTestId('text-card-add-choice'))
  })

  it('canvas masqué (vue Script) ou palier lire : absent', () => {
    renderCard(false, baseData, {}, true)
    expect(screen.queryByTestId('why-button')).toBeNull()
  })

  it('palier lire : absent', () => {
    useGraphViewStore.setState({ zoomTier: 'read' })
    renderCard()
    expect(screen.queryByTestId('why-button')).toBeNull()
  })
})

describe('TextCardNode — médaillon du locuteur (story 20.20 lot C)', () => {
  const GRISH = '1c36e4d21b4580f28124e9ddf8d9359e'

  function renderInScene(ambiance: AppearanceAmbiance) {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance } })
    const props = { id: 'START', data: baseData, selected: false } as unknown as ComponentProps<typeof TextCardNode>
    return render(
      <ReactFlowProvider>
        <TextCardAmbianceProvider>
          <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
            <TextCardNode {...props} />
          </div>
        </TextCardAmbianceProvider>
      </ReactFlowProvider>,
    )
  }

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: baseData }],
      canEditDocument: true,
      scene: {
        npcs: [{ entryId: GRISH, name: 'Grish' }],
        pc: { entryId: null, name: 'Uresaïr' },
        place: { entryId: null, name: 'Caravane-atelier' },
        brief: '',
        linkedEntries: [],
      },
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    useGddImageStore.getState().reset()
    // Une relecture de l'index peut partir au démontage, après la remise à zéro du store.
    gddImageApi.getGddImageIndex.mockReset().mockResolvedValue({})
    gddImageApi.getGddImageBlob.mockReset().mockResolvedValue(new Blob(['webp']))
  })

  afterEach(() => {
    useGddImageStore.getState().reset()
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
  })

  it('Réduite, palier « écrire » : pastille de 20 px aux couleurs du locuteur, sans requête d’image', () => {
    renderInScene('reduite')
    const header = screen.getByTestId('text-card-header')
    const medallion = within(header).getByTestId('text-card-medallion')
    expect(medallion).toHaveTextContent('GR')
    expect(medallion).toHaveAttribute('aria-hidden', 'true')
    expect(medallion).toHaveStyle({ width: '20px', height: '20px', margin: '-2px 0px' })
    expect(medallion.style.background).toBe(redesignSpeaker.first)
    // L'en-tête garde sa ligne de 16 px : la hauteur estimée de la carte ne bouge pas.
    expect(header).toHaveStyle({ lineHeight: '16px' })
    expect(medallion.nextElementSibling).toHaveAttribute('data-testid', 'text-card-header-text')
    expect(gddImageApi.getGddImageIndex).not.toHaveBeenCalled()
  })

  it('Pleine : portrait de la fiche du locuteur, même place', async () => {
    gddImageApi.getGddImageIndex.mockResolvedValue({ [GRISH]: { version: 'v1', source: 'manual' } })
    gddImageApi.getGddImageBlob.mockResolvedValue(new Blob(['webp']))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:grish')
    try {
      renderInScene('pleine')
      const portrait = await screen.findByTestId('text-card-medallion-portrait')
      expect(portrait).toHaveAttribute('src', 'blob:grish')
      expect(portrait).toHaveStyle({ width: '20px', height: '20px', margin: '-2px 0px' })
      expect(gddImageApi.getGddImageBlob).toHaveBeenCalledWith(GRISH, 'portrait', 'v1')
    } finally {
      createObjectURL.mockRestore()
    }
  })

  it('paliers « lire » et « situer » : aucun médaillon', () => {
    useGraphViewStore.setState({ zoomTier: 'read' })
    const { unmount } = renderInScene('pleine')
    expect(screen.queryByTestId('text-card-medallion')).toBeNull()
    unmount()
    useGraphViewStore.setState({ zoomTier: 'situate' })
    renderInScene('pleine')
    expect(screen.queryByTestId('text-card-medallion')).toBeNull()
    expect(screen.queryByTestId('text-card-medallion-portrait')).toBeNull()
  })

  it('Aucune : rien', () => {
    renderInScene('aucune')
    expect(screen.queryByTestId('text-card-medallion')).toBeNull()
  })

  it('locuteur hors fiche : ses initiales sur le fond relevé', () => {
    useGraphStore.setState({
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...baseData, speaker: 'Korga' } }],
    })
    const props = { id: 'START', data: { ...baseData, speaker: 'Korga' }, selected: false } as unknown as ComponentProps<
      typeof TextCardNode
    >
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'reduite' } })
    render(
      <ReactFlowProvider>
        <TextCardAmbianceProvider>
          <TextCardNode {...props} />
        </TextCardAmbianceProvider>
      </ReactFlowProvider>,
    )
    expect(screen.getByTestId('text-card-medallion')).toHaveTextContent('KO')
  })
})

