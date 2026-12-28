/** Ce que l'auteur doit lire quelle que soit sa vue ne vit pas dans le volet du graphe, masqué hors de la sienne. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useAnnouncerStore } from '../../../store/announcerStore'
import { openScene } from '../../../testFixtures/openScene'
import type { SceneView } from '../../../utils/sceneRoute'
import { OpenScene } from './OpenScene'

vi.mock('./sceneParts', () => ({
  GraphEditor: () => null,
  PlayView: () => null,
  SceneLotReview: () => null,
  SceneSheetBar: () => null,
  ScriptView: () => null,
}))

const noop = () => {}

function openIn(view: SceneView) {
  render(
    <MemoryRouter>
      <OpenScene
        sceneId="forgeron"
        view={view}
        views={{ switchView: noop, showGraphView: noop, openInGraph: noop, openInScript: noop, openPlayedInGraph: noop } as never}
        entry={null}
        loaded
        layout={{ compact: false, tier: 'large' } as never}
        focus={{ active: false, toggle: noop }}
        lotAllowed={false}
        reviewShown={false}
        onCloseReview={noop}
        onDialogueListChanged={noop}
        onActiveDialogueDeleted={noop}
      />
    </MemoryRouter>,
  )
}

describe('OpenScene : messages communs aux trois vues', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'ana', username: 'ana', role: 'writer', is_active: true }, isAuthenticated: true })
    useGraphStore.getState().resetGraph()
    useAnnouncerStore.setState({ announcements: [] })
  })
  afterEach(() => {
    cleanup()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it.each(['script', 'graphe', 'jouer'] as const)('saisie retrouvée et annulation : lisible et annoncée une fois en vue %s', (view) => {
    openIn(view)
    const said = () => useAnnouncerStore.getState().announcements.filter(({ source }) => source === 'history')
    act(() =>
      useGraphStore.setState({
        documentId: 'forgeron',
        historyAnnouncement: { message: 'Annulé : réplique modifiée', seq: 1 },
        journalRecovery: {
          documentId: 'forgeron',
          conflict: false,
          recovered: null,
          base: null,
          entry: {
            userId: 'ana',
            documentId: 'forgeron',
            seq: 4,
            baseRevision: 3,
            savedAt: Date.now(),
            document: { schemaVersion: '1.2.0', nodes: [] },
            scene: null,
            layout: {},
            flagBindings: [],
          },
        },
      }),
    )
    // `getByRole` ignore ce que masque un parent.
    expect(screen.getByRole('region', { name: 'Modifications retrouvées' })).toBeVisible()
    expect(said().map(({ message }) => message)).toEqual(['Annulé : réplique modifiée'])
  })

  it('une annulation s’annonce par ce qu’elle remet', () => {
    openScene({
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour', choices: [] },
        },
      ],
      edges: [],
    })
    openIn('script')
    expect(useAnnouncerStore.getState().announcements).toEqual([])

    act(() => {
      useGraphStore.getState().updateNode('START', { data: { line: 'Bonjour toi' } })
      useGraphStore.getState().undo()
    })

    expect(useAnnouncerStore.getState().announcements.map(({ message }) => message)).toEqual([
      'Annulé : réplique de Grish — « Bonjour »',
    ])
  })
})
