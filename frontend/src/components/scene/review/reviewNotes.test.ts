/**
 * Gestes des notes de relecture (story 20.14 lot B) : chemin d'une note, « aller à » jusqu'au
 * passage, repli sur le Script quand le graphe n'a pas de champ ouvert.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneReviewNote } from '../../../api/sceneReview'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { reviewNotePath, revealPassage, rewritePassage } from './reviewNotes'

const NODES = [
  { id: 'START', title: 'Ouverture', line: 'La toile, toujours la toile.', choices: [] },
  { id: 'node-a', title: 'Réussite', line: 'Une toile.', choices: [] },
]

const note = (overrides: Partial<SceneReviewNote> = {}): SceneReviewNote => ({
  id: 'n-1',
  node_id: 'START',
  field: 'line',
  choice_id: null,
  start: 3,
  end: 8,
  excerpt: 'toile',
  kind: 'quality',
  title: 'Image reprise',
  comment: '',
  related: [{ node_id: 'START', field: 'line', choice_id: null, start: 22, end: 27, excerpt: 'toile' }],
  ...overrides,
})

describe('notes de relecture : gestes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] })
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ documentId: 'scene.json', document: { nodes: NODES } as never })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('passages liés dans la même réplique : chemin court, jamais « 1 RÉPLIQUES »', () => {
    expect(reviewNotePath(NODES, note())).toBe('OUVERTURE')
    const across = note({ related: [{ node_id: 'node-a', field: 'line', choice_id: null, start: 4, end: 9, excerpt: 'toile' }] })
    expect(reviewNotePath(NODES, across)).toBe('2 RÉPLIQUES')
  })

  it('« aller à » amène le passage souligné au centre, une fois le bloc rendu', () => {
    revealPassage(note(), 'script')
    const scroll = vi.fn()
    document.body.innerHTML =
      '<div data-testid="script-view"><article data-block="START"><span data-review-note="n-1">toile</span></article></div>'
    ;(document.querySelector('[data-review-note]') as HTMLElement).scrollIntoView = scroll
    vi.advanceTimersToNextFrame()
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
  })

  it('graphe sans champ ouvert : « réécrire » finit par ouvrir le Script', () => {
    const before = useGraphViewStore.getState().scriptViewRequests
    rewritePassage(note(), 'graphe')
    for (let i = 0; i < 25; i++) vi.advanceTimersToNextFrame()
    expect(useGraphViewStore.getState().scriptViewRequests).toBe(before + 1)
  })
})
