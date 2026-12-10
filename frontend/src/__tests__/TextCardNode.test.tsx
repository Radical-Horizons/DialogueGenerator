/**
 * Stories 20.2, 20.7, 18.5b et 18.6 : carte de 360 px par palier (board `Carte`), un port par
 * réponse, clic qui monte le champ d'écriture (réplique ou réponse) au palier « écrire », carte à
 * valider, entrée sous condition ; ajouter et supprimer une réponse (18.6, lot B) ; locuteur et titre
 * écrits dans l'en-tête (18.7).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { TEXT_CARD_DRAG_HANDLE_CLASS } from '../utils/textCardLayout'
import { TextCardCanvasHiddenContext } from '../components/graph/nodes/textCardCanvasContext'
import { toastManager } from '../components/shared/Toast'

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
  // Le `div` tient la place du nœud React Flow, qui sélectionne au clic et focalise au double-clic.
  return render(
    <ReactFlowProvider>
      <TextCardCanvasHiddenContext.Provider value={canvasHidden}>
        <div {...wrapper}>
          <TextCardNode {...props} />
        </div>
      </TextCardCanvasHiddenContext.Provider>
    </ReactFlowProvider>
  )
}

const readBox = () => screen.getByTestId('dialogue-line-read')

const card = () => screen.getByTestId('graph-node-content')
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
    useUiLayoutStore.setState({ inspectorTab: 'node' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('palier écrire : 360 px, réplique bornée à 12 lignes avec « LIRE TOUT », réponses entières', () => {
    renderCard()
    expect(card().style.width).toBe('360px')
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

    beforeEach(() => useGraphViewStore.getState().closeAIGeneration())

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

    it('test retiré : un seul port, aucune ligne d’issue, même si les champs traînent', () => {
      renderCard(false, tested({ ...ALL, test: undefined }))
      expect(handleIds()).toEqual(['choice:c0'])
      expect(rows()).toEqual([])
    })

    it('« À ÉCRIRE » est un bouton qui ouvre le panneau, réponse déjà choisie, sans sélectionner la carte', () => {
      const onClick = vi.fn()
      renderCard(false, { ...baseData, choices: [{ text: 'Avant', targetNode: 'n2' }, ...tested().choices] }, { onClick })
      const button = screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 02' })
      expect(button.tagName).toBe('BUTTON')
      fireEvent.click(button)
      expect(useGraphViewStore.getState()).toMatchObject({ aiGenerationNodeId: 'START', aiGenerationChoiceIndex: 1 })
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
          .map((h) => h.style.borderStyle)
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
      useGraphStore.setState({ acceptNode, rejectNode })
      renderCard(false, pending)

      const footer = screen.getByTestId('text-card-pending-actions')
      const buttons = Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)
      expect(buttons).toEqual(['Garder', 'Régénérer', 'Rejeter'])
      expect((footer.querySelector('button') as HTMLButtonElement).style.height).toBe('26px')

      fireEvent.click(screen.getByRole('button', { name: 'Garder' }))
      await waitFor(() => expect(acceptNode).toHaveBeenCalledWith('START'))
      fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }))
      await waitFor(() => expect(rejectNode).toHaveBeenCalledWith('START'))
    })

    it('Régénérer ouvre la modale de régénération pré-remplie', async () => {
      const regenerateNode = vi.fn().mockResolvedValue(undefined)
      useGraphStore.setState({ regenerateNode })
      renderCard(false, pending)

      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
      const dialog = await screen.findByRole('dialog')
      expect(dialog.querySelector('textarea')?.value).toBe('Plus sec.')
    })

    it('un clic ou un double-clic dans la modale ne remonte pas jusqu’au nœud', async () => {
      useGraphStore.setState({ regenerateNode: vi.fn().mockResolvedValue(undefined) })
      const onClick = vi.fn()
      const onDoubleClick = vi.fn()
      renderCard(false, pending, { onClick, onDoubleClick })
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
      onClick.mockClear()

      const dialog = await screen.findByRole('dialog')
      const field = dialog.querySelector('textarea') as HTMLTextAreaElement
      fireEvent.click(field)
      fireEvent.doubleClick(field)
      fireEvent.keyDown(field, { key: 'Delete' })
      expect(onClick).not.toHaveBeenCalled()
      expect(onDoubleClick).not.toHaveBeenCalled()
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
      // Le panneau n'est ni ouvert ni sollicité.
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      expect(useUiLayoutStore.getState().inspectorTab).toBe('node')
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

    it('ÉCHAP : texte gardé, focus sur la lecture, « EN ÉCRITURE » retiré', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      fireEvent.change(field(), { target: { value: 'Gardé.' } })
      fireEvent.keyDown(field(), { key: 'Escape' })
      expect(card().querySelector('textarea')).toBeNull()
      expect(readBox()).toHaveFocus()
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

    it('le palier change pendant l’écriture : l’en-tête ne dit plus « EN ÉCRITURE »', () => {
      renderCard(true, baseData, selectOnClick)
      fireEvent.click(readBox())
      act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
      act(() => useGraphViewStore.setState({ zoomTier: 'write' }))
      expect(screen.queryByTestId('text-card-writing')).not.toBeInTheDocument()
      expect(card().querySelector('textarea')).toBeNull()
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

    it('demande d’édition : servie au palier « écrire », curseur en fin ; attend sinon', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderCard(true)
      act(() => useGraphViewStore.getState().requestNodeEdit('START'))
      expect(card().querySelector('textarea')).toBeNull()
      expect(useGraphViewStore.getState().nodeEditRequest).toBe('START')

      act(() => useGraphViewStore.setState({ zoomTier: 'write' }))
      expect(field()).toHaveFocus()
      expect(field().selectionStart).toBe(longLine.length)
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      expect(screen.getByTestId('text-card-writing')).toBeInTheDocument()
    })

    it('canvas masqué (vue Script) : la demande reste pour la vue affichée', () => {
      renderCard(true, baseData, {}, true)
      act(() => useGraphViewStore.getState().requestNodeEdit('START'))
      expect(card().querySelector('textarea')).toBeNull()
      expect(useGraphViewStore.getState().nodeEditRequest).toBe('START')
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
          <StoreCard />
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
      expect(storeChoices()[2]).toEqual({ choiceId: 'choice_START_0', text: '', targetNode: 'END' })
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
      expect(storeChoices()).toEqual([{ choiceId: 'choice_START_0', text: '', targetNode: 'n2' }])
      expect(screen.queryByText('SUITE →')).not.toBeInTheDocument()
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

    beforeEach(() => useGraphViewStore.getState().closeAIGeneration())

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

    it('« À ÉCRIRE » d’une ligne d’issue ouvre le panneau sur cette issue seule', () => {
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12', testSuccessNode: 'n3' }])
      renderStoreCard()
      fireEvent.click(screen.getByRole('button', { name: 'Écrire l’issue Échec de la réponse 01' }))
      expect(useGraphViewStore.getState()).toMatchObject({
        aiGenerationNodeId: 'START',
        aiGenerationChoiceIndex: 0,
        aiGenerationOutcome: 'failure',
      })
    })

    it('« 4 ISSUES · À ÉCRIRE » ouvre le panneau sur toutes les issues', () => {
      setChoices([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      renderStoreCard()
      fireEvent.click(screen.getByRole('button', { name: 'Écrire les 4 issues de la réponse 01' }))
      expect(useGraphViewStore.getState()).toMatchObject({ aiGenerationChoiceIndex: 0, aiGenerationOutcome: null })
    })
  })
})
