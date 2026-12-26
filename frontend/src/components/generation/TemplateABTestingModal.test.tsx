/**
 * Tests du modal A/B templates (lancer, historique, pouce, relance).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { TemplateABTestingModal } from './TemplateABTestingModal'
import type { ABTestResult, Template } from '../../types/template'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'

const mockList = vi.fn()
const mockStart = vi.fn()
const mockGet = vi.fn()
const mockFeedback = vi.fn()
const mockRerun = vi.fn()
const mockToast = vi.fn()
const mockCreateNewScene = vi.fn()

vi.mock('../../api/templates', () => ({
  listAbTestsApi: (...args: unknown[]) => mockList(...args),
  startAbTestApi: (...args: unknown[]) => mockStart(...args),
  getAbTestApi: (...args: unknown[]) => mockGet(...args),
  patchAbTestFeedbackApi: (...args: unknown[]) => mockFeedback(...args),
  rerunAbTestApi: (...args: unknown[]) => mockRerun(...args),
}))

vi.mock('../shared', () => ({
  useToast: () => mockToast,
}))

vi.mock('../../hooks/useNewScene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useNewScene')>()
  return {
    ...actual,
    useNewScene: () => ({
      canCreate: actual.useIsSceneWriter(),
      creating: false,
      error: null,
      createNewScene: mockCreateNewScene,
    }),
  }
})

function template(id: string, name: string): Template {
  return {
    id,
    name,
    description: '',
    category: 'Général',
    icon: '📋',
    metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T10:00:00Z' },
    configuration: {
      characters: ['char-alpha'],
      locations: ['loc-alpha'],
      region: 'loc-alpha',
      sceneType: 'Generic',
      instructions: 'Brief',
    },
  }
}

function completedResult(overrides: Partial<ABTestResult> = {}): ABTestResult {
  return {
    testId: 'test-1',
    status: 'completed',
    current: 2,
    total: 2,
    createdAt: '2026-08-16T10:00:00Z',
    templateAId: 'tpl-a',
    templateBId: 'tpl-b',
    templateAName: 'Alpha',
    templateBName: 'Beta',
    generationsPerTemplate: 1,
    maxDepth: 1,
    parentTestId: null,
    winnerTemplateId: 'tpl-a',
    scoreVarianceNote: 'Variance ±1',
    generations: [
      {
        id: 'gen-1',
        templateId: 'tpl-a',
        templateName: 'Alpha',
        index: 0,
        overallScore: 8,
        criteria: [
          { criterionId: 'narrative_coherence', label: 'Cohérence narrative', score: 8 },
          { criterionId: 'characterization', label: 'Caractérisation', score: 8 },
          { criterionId: 'agency', label: 'Agentivité', score: 8 },
          { criterionId: 'style', label: 'Style', score: 8 },
        ],
        costEur: 0.1,
        durationMs: 10,
        thumb: null,
        error: null,
      },
    ],
    totals: {
      templateA: {
        meanOverall: 8,
        scoredCount: 1,
        totalCostEur: 0.1,
        totalDurationMs: 10,
        thumbsUp: 0,
        thumbsDown: 0,
      },
      templateB: {
        meanOverall: 5,
        scoredCount: 1,
        totalCostEur: 0.2,
        totalDurationMs: 12,
        thumbsUp: 0,
        thumbsDown: 0,
      },
    },
    error: null,
    ...overrides,
  }
}

describe('TemplateABTestingModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer' } as never })
    mockList.mockResolvedValue([])
    mockStart.mockResolvedValue({ testId: 'test-1', status: 'queued', current: 0, total: 2 })
    mockGet.mockResolvedValue(completedResult())
    mockFeedback.mockResolvedValue(
      completedResult({
        generations: [
          {
            ...completedResult().generations[0],
            thumb: 'up',
          },
        ],
      }),
    )
    mockRerun.mockResolvedValue({ testId: 'test-2', status: 'queued', current: 0, total: 2 })
  })

  it('affiche l’empty state historique', async () => {
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    expect(await screen.findByTestId('ab-test-history-empty')).toHaveTextContent('Aucun test A/B')
  })

  it('lancement refusé : la raison du serveur s’affiche', async () => {
    mockStart.mockRejectedValue(
      Object.assign(new Error('Request failed with status code 404'), {
        response: { status: 404, data: { error: { code: 'NOT_FOUND', message: 'Template introuvable' } } },
      }),
    )
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.change(screen.getByTestId('ab-test-template-a'), { target: { value: 'tpl-a' } })
    fireEvent.change(screen.getByTestId('ab-test-template-b'), { target: { value: 'tpl-b' } })
    fireEvent.click(screen.getByTestId('ab-test-launch-btn'))
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Template introuvable', 'error'))
  })

  it('lance un test et affiche le gagnant + barres', async () => {
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.change(screen.getByTestId('ab-test-template-a'), { target: { value: 'tpl-a' } })
    fireEvent.change(screen.getByTestId('ab-test-template-b'), { target: { value: 'tpl-b' } })
    fireEvent.change(screen.getByTestId('ab-test-n'), { target: { value: '1' } })
    fireEvent.click(screen.getByTestId('ab-test-launch-btn'))
    await waitFor(() => {
      expect(mockStart).toHaveBeenCalledWith({
        templateAId: 'tpl-a',
        templateBId: 'tpl-b',
        generationsPerTemplate: 1,
        maxDepth: 2,
        winnerMode: 'score',
      })
    })
    expect(await screen.findByTestId('ab-test-winner')).toHaveTextContent('Alpha')
    expect(screen.getAllByTestId('ab-test-score-bar').length).toBeGreaterThan(0)
    expect(screen.getByTestId('ab-test-criteria-gen-1')).toHaveTextContent('Cohérence narrative')
  })

  it('enregistre un pouce sans changer le gagnant affiché', async () => {
    mockList.mockResolvedValue([
      {
        testId: 'test-1',
        status: 'completed',
        createdAt: '2026-08-16T10:00:00Z',
        templateAId: 'tpl-a',
        templateBId: 'tpl-b',
        templateAName: 'Alpha',
        templateBName: 'Beta',
        winnerTemplateId: 'tpl-a',
        parentTestId: null,
        meanScoreA: 8,
        meanScoreB: 5,
      },
    ])
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.click(await screen.findByTestId('ab-test-history-item-test-1'))
    await screen.findByTestId('ab-test-thumb-up-gen-1')
    fireEvent.click(screen.getByTestId('ab-test-thumb-up-gen-1'))
    await waitFor(() => {
      expect(mockFeedback).toHaveBeenCalledWith('test-1', { generationId: 'gen-1', thumb: 'up' })
    })
    expect(screen.getByTestId('ab-test-winner')).toHaveTextContent('Alpha')
  })

  it('relance depuis un run terminé', async () => {
    mockGet
      .mockResolvedValueOnce(completedResult())
      .mockResolvedValueOnce(
        completedResult({ testId: 'test-2', parentTestId: 'test-1' }),
      )
      .mockResolvedValueOnce(completedResult())
    mockList.mockResolvedValue([
      {
        testId: 'test-1',
        status: 'completed',
        createdAt: '2026-08-16T10:00:00Z',
        templateAId: 'tpl-a',
        templateBId: 'tpl-b',
        templateAName: 'Alpha',
        templateBName: 'Beta',
        winnerTemplateId: 'tpl-a',
        parentTestId: null,
        meanScoreA: 8,
        meanScoreB: 5,
      },
    ])
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.click(await screen.findByTestId('ab-test-history-item-test-1'))
    await screen.findByTestId('ab-test-rerun-btn')
    fireEvent.click(screen.getByTestId('ab-test-rerun-btn'))
    await waitFor(() => {
      expect(mockRerun).toHaveBeenCalledWith('test-1')
    })
    expect(await screen.findByTestId('ab-test-overlay')).toBeInTheDocument()
  })

  it('serveur redémarré pendant l’essai : le suivi tient, dit « interrompu », s’arrête et permet de relancer', async () => {
    vi.useFakeTimers()
    const running = completedResult({ status: 'running', current: 1, total: 2, winnerTemplateId: null })
    mockGet
      .mockResolvedValueOnce(running)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce({ response: { status: 502 } })
      .mockResolvedValue({ ...running, status: 'interrupted', error: 'Essai coupé par un arrêt du serveur.' })
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.change(screen.getByTestId('ab-test-template-a'), { target: { value: 'tpl-a' } })
    fireEvent.change(screen.getByTestId('ab-test-template-b'), { target: { value: 'tpl-b' } })
    await act(async () => fireEvent.click(screen.getByTestId('ab-test-launch-btn')))
    expect(screen.getByTestId('ab-test-status')).toHaveTextContent('Statut : en cours (1/2)')
    expect(screen.getByTestId('ab-test-rerun-btn')).toBeDisabled()

    await act(async () => vi.advanceTimersByTimeAsync(3000))
    expect(screen.getByTestId('ab-test-status')).toHaveTextContent('Statut : interrompu (1/2)')
    expect(screen.getByTestId('ab-test-result-error')).toHaveTextContent('Essai coupé par un arrêt du serveur.')
    expect(screen.getByTestId('ab-test-rerun-btn')).toBeEnabled()
    await act(async () => vi.advanceTimersByTimeAsync(3000))
    expect(mockGet).toHaveBeenCalledTimes(4)
    vi.useRealTimers()
  })

  it('affiche l’évolution des scores d’un template', async () => {
    mockList.mockResolvedValue([
      {
        testId: 'test-old',
        status: 'completed',
        createdAt: '2026-08-16T00:00:00Z',
        templateAId: 'tpl-a',
        templateBId: 'tpl-b',
        templateAName: 'Alpha',
        templateBName: 'Beta',
        winnerTemplateId: 'tpl-a',
        parentTestId: null,
        meanScoreA: 7,
        meanScoreB: 4,
      },
      {
        testId: 'test-new',
        status: 'completed',
        createdAt: '2026-08-17T00:00:00Z',
        templateAId: 'tpl-a',
        templateBId: 'tpl-b',
        templateAName: 'Alpha',
        templateBName: 'Beta',
        winnerTemplateId: 'tpl-a',
        parentTestId: null,
        meanScoreA: 9,
        meanScoreB: 4,
      },
    ])
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.change(await screen.findByTestId('ab-test-evolution'), {
      target: { value: 'tpl-a' },
    })
    const bars = screen.getAllByTestId('ab-test-score-bar')
    expect(bars[0]).toHaveTextContent('7.0')
    expect(bars[1]).toHaveTextContent('9.0')
  })

  const historyItem = {
    testId: 'test-1',
    status: 'completed' as const,
    createdAt: '2026-08-16T10:00:00Z',
    templateAId: 'tpl-a',
    templateBId: 'tpl-b',
    templateAName: 'Alpha',
    templateBName: 'Beta',
    winnerTemplateId: 'tpl-a',
    parentTestId: null,
    meanScoreA: 8,
    meanScoreB: 5,
  }

  it('invité : historique et résultats lisibles, ni « Lancer », ni « Relancer », ni pouces', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
    mockList.mockResolvedValue([historyItem])
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    expect(screen.queryByTestId('ab-test-launch-btn')).not.toBeInTheDocument()
    expect(screen.getByTestId('ab-test-guest')).toBeInTheDocument()
    fireEvent.click(await screen.findByTestId('ab-test-history-item-test-1'))
    expect(await screen.findByTestId('ab-test-winner')).toHaveTextContent('Alpha')
    expect(screen.queryByTestId('ab-test-rerun-btn')).not.toBeInTheDocument()
    expect(screen.queryByTestId('ab-test-thumb-up-gen-1')).not.toBeInTheDocument()
  })

  /** Essai dont l'arbre porte une réponse simple, une réponse testée et un renvoi. */
  const TREE = {
    schemaVersion: '1.2.0',
    title: 'A/B Alpha #1',
    nodes: [
      {
        id: 'START',
        speaker: 'Grish',
        title: 'Le seuil',
        line: '*Il lève la tête.* Qui va là ?',
        choices: [
          { choiceId: 'c1', text: 'Un ami.', targetNode: 'n1' },
          {
            choiceId: 'c2',
            text: 'Le bousculer.',
            test: 'Corps+Force:12',
            testSuccessNode: 'n2',
            testFailureNode: 'n3',
          },
          { choiceId: 'c3', text: 'Partir.' },
        ],
      },
      { id: 'n1', speaker: 'Grish', line: 'Alors entre.', choices: [{ choiceId: 'c4', text: 'Revenir.', targetNode: 'START' }] },
      { id: 'n2', speaker: 'Grish', line: 'Il recule.' },
      { id: 'n3', speaker: 'Grish', line: 'Il tient bon.' },
    ],
  }

  const withTree = () =>
    completedResult({ generations: [{ ...completedResult().generations[0], document: TREE }] })

  async function openTree() {
    mockList.mockResolvedValue([historyItem])
    mockGet.mockResolvedValue(withTree())
    render(
      <TemplateABTestingModal
        isOpen
        onClose={vi.fn()}
        templates={[template('tpl-a', 'Alpha'), template('tpl-b', 'Beta')]}
        prebuiltTemplates={[]}
      />,
    )
    fireEvent.click(await screen.findByTestId('ab-test-history-item-test-1'))
    fireEvent.click(await screen.findByTestId('ab-test-read-gen-1'))
    return within(screen.getByTestId('ab-tree-reader-gen-1'))
  }

  it('l’arbre se lit dans la fenêtre : une réponse se suit d’un clic, le graphe ouvert ne bouge pas', async () => {
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: [] } })
    const before = useGraphStore.getState()
    const tree = await openTree()

    expect(tree.getByText('Qui va là ?')).toBeInTheDocument()
    expect(tree.getByText('Alors entre.')).toBeInTheDocument()
    expect(tree.getByRole('button', { name: /^Réponse 01 · Un ami/ })).toHaveAttribute('aria-pressed', 'true')
    expect(tree.getByTestId('ab-tree-ending')).toHaveTextContent('RETOUR À « Le seuil »')

    fireEvent.click(tree.getByRole('button', { name: /^Réponse 03/ }))
    expect(tree.queryByText('Alors entre.')).not.toBeInTheDocument()
    expect(tree.getByTestId('ab-tree-ending')).toHaveTextContent('SUITE À ÉCRIRE')

    expect(useGraphStore.getState()).toBe(before)
    expect(screen.queryByText('Ouvrir dans le graphe')).not.toBeInTheDocument()
  })

  it('réponse testée : l’issue suivie se choisit', async () => {
    const tree = await openTree()
    fireEvent.click(tree.getByRole('button', { name: /^Réponse 02/ }))
    expect(tree.getByText('Il recule.')).toBeInTheDocument()
    expect(tree.getByTestId('ab-tree-ending')).toHaveTextContent('FIN')

    fireEvent.click(tree.getByRole('button', { name: 'ÉCHEC' }))
    expect(tree.getByText('Il tient bon.')).toBeInTheDocument()
    expect(tree.queryByText('Il recule.')).not.toBeInTheDocument()
  })

  it('la lecture se referme', async () => {
    await openTree()
    fireEvent.click(screen.getByTestId('ab-test-read-gen-1'))
    expect(screen.queryByTestId('ab-tree-reader-gen-1')).not.toBeInTheDocument()
  })

  it('« Garder comme scène » crée une scène avec cet arbre', async () => {
    await openTree()
    fireEvent.click(screen.getByRole('button', { name: 'Garder comme scène' }))
    expect(mockCreateNewScene).toHaveBeenCalledWith({ document: TREE, title: 'Alpha #1' })
  })

  it('invité : l’arbre se lit, sans « Garder comme scène »', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
    const tree = await openTree()
    expect(tree.getByText('Alors entre.')).toBeInTheDocument()
    expect(screen.queryByTestId('ab-test-keep-gen-1')).not.toBeInTheDocument()
  })
})
