/**
 * Diagnostics continus (story 20.14) : un recalcul 300 ms après la dernière modification du
 * document, sans requête réseau ; un autre dialogue est calculé aussitôt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from './graphStore'
import {
  choiceDiagnosticKey,
  flushSceneDiagnostics,
  SCENE_DIAGNOSTICS_DELAY_MS,
  selectNodeDiagnostic,
  useSceneDiagnosticsStore,
} from './sceneDiagnosticsStore'
import { exportCheckLine } from '../components/scene/shell/sceneHealth'

const doc = (line: string, choiceText: string) => ({
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', line, choices: [{ choiceId: 'c-1', text: choiceText, targetNode: 'node-b' }] },
    { id: 'node-b', line: 'Suite.', choices: [] },
  ],
})

const computeCount = () => useSceneDiagnosticsStore.getState().computeCount

beforeEach(() => {
  vi.useFakeTimers()
  useGraphStore.setState({ documentId: 'forge', document: doc('Bonjour.', 'Oui.') as never })
  flushSceneDiagnostics()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('sceneDiagnosticsStore', () => {
  it('frappe continue : un seul recalcul, 300 ms après la dernière modification, sans réseau', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const before = computeCount()
    for (let i = 0; i < 5; i += 1) {
      useGraphStore.setState({ document: doc(`Bonjour${'.'.repeat(i)}`, i === 4 ? '' : 'Oui.') as never })
      vi.advanceTimersByTime(SCENE_DIAGNOSTICS_DELAY_MS - 50)
    }
    expect(computeCount()).toBe(before)
    vi.advanceTimersByTime(49)
    expect(computeCount()).toBe(before)
    vi.advanceTimersByTime(1)
    expect(computeCount()).toBe(before + 1)
    expect(fetchSpy).not.toHaveBeenCalled()

    const marked = useSceneDiagnosticsStore.getState().byChoice.get(choiceDiagnosticKey('START', 'c-1'))
    expect(marked?.kind).toBe('empty-linked-choice')
    expect(useSceneDiagnosticsStore.getState().diagnostics.errors).toHaveLength(1)
  })

  it('un document inchangé ne relance rien', () => {
    const before = computeCount()
    useGraphStore.setState({ isSaving: true })
    vi.advanceTimersByTime(SCENE_DIAGNOSTICS_DELAY_MS * 2)
    expect(computeCount()).toBe(before)
  })

  it('scène ouverte : ses problèmes sont là tout de suite, jamais « aucun » d’abord', () => {
    const before = computeCount()
    const seen: number[] = []
    const stop = useSceneDiagnosticsStore.subscribe((s) => seen.push(s.diagnostics.errors.length))
    useGraphStore.setState({ documentId: 'autre', document: doc('Salut.', '') as never })
    stop()
    expect(useSceneDiagnosticsStore.getState().documentId).toBe('autre')
    expect(new Set(seen)).toEqual(new Set([1]))
    vi.advanceTimersByTime(SCENE_DIAGNOSTICS_DELAY_MS * 2)
    expect(computeCount()).toBe(before + 1)
  })

  it('réplique vide marquée sur la réplique ; un autre dialogue vide les diagnostics aussitôt', () => {
    useGraphStore.setState({ document: doc('', 'Oui.') as never })
    vi.advanceTimersByTime(SCENE_DIAGNOSTICS_DELAY_MS)
    expect(selectNodeDiagnostic('START')(useSceneDiagnosticsStore.getState())?.kind).toBe('empty-line')

    useGraphStore.setState({ documentId: 'autre', document: doc('Salut.', 'Oui.') as never })
    expect(selectNodeDiagnostic('START')(useSceneDiagnosticsStore.getState())).toBeNull()
    expect(useSceneDiagnosticsStore.getState().documentId).toBe('autre')
    vi.advanceTimersByTime(SCENE_DIAGNOSTICS_DELAY_MS)
    expect(useSceneDiagnosticsStore.getState().diagnostics.errors).toEqual([])
  })

  it('vérification de l’export : une modification du même dialogue la rend « À REVÉRIFIER », un autre dialogue l’efface', () => {
    const at = new Date(2026, 11, 16, 11, 24).toISOString()
    useSceneDiagnosticsStore.getState().setExportCheck({ status: 'valid', at })
    expect(exportCheckLine(useSceneDiagnosticsStore.getState().exportCheck)).toBe(
      'EXPORT : VALIDATION STRICTE · VALIDE · 11:24',
    )
    useGraphStore.setState({ document: doc('Bonjour !', 'Oui.') as never })
    expect(useSceneDiagnosticsStore.getState().exportCheck).toEqual({ status: 'valid', at, stale: true })
    expect(exportCheckLine(useSceneDiagnosticsStore.getState().exportCheck)).toBe(
      'EXPORT : VALIDATION STRICTE · VALIDE · 11:24 · À REVÉRIFIER',
    )

    useSceneDiagnosticsStore.getState().setExportCheck({ status: 'invalid', at, issues: [{ code: 'x', message: 'a' }] })
    useGraphStore.setState({ document: doc('Bonjour ?', 'Oui.') as never })
    expect(exportCheckLine(useSceneDiagnosticsStore.getState().exportCheck)).toBe(
      'EXPORT : VALIDATION STRICTE · 1 ERREUR · 11:24 · À REVÉRIFIER',
    )

    useGraphStore.setState({ documentId: 'autre', document: doc('Salut.', 'Oui.') as never })
    expect(useSceneDiagnosticsStore.getState().exportCheck).toEqual({ status: 'idle' })
  })
})
