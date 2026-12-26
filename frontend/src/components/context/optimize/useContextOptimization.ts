import { useCallback, useEffect, useRef, useState } from 'react'
import { optimizeContextSelection } from '../../../api/context'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import type { ContextSelection, OptimizeContextRequest, OptimizeContextResponse } from '../../../types/api'
import { getErrorMessage } from '../../../types/errors'

/** Sélection optimisée et destination de la proposition. */
export interface ContextOptimizeSource {
  selections: ContextSelection
  /** Plafond demandé, affiché en face du résultat. */
  maxTokens: number
  buildRequest: () => OptimizeContextRequest
  apply: (proposed: ContextSelection) => void
  /** Capture l'état courant ; la fonction rendue le restaure (« Annuler »). */
  snapshot: () => () => void
}

type Phase = 'loading' | 'preview' | 'report'

/**
 * Proposition d'optimisation : demandée au montage puis à chaque règle changée, appliquée par `accept`,
 * défaite par `undo`.
 */
export function useContextOptimization(source: ContextOptimizeSource) {
  const sourceRef = useRef(source)
  sourceRef.current = source
  const pinnedKeys = useContextConfigStore((s) => s.contextOptimizationPinnedKeys)
  const strategy = useContextConfigStore((s) => s.contextOptimizationStrategy)
  const proxyThreshold = useContextConfigStore((s) => s.contextOptimizationProxyThreshold)
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<OptimizeContextResponse | null>(null)
  const restoreRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    let cancelled = false
    restoreRef.current = sourceRef.current.snapshot()
    setPhase('loading')
    setError(null)
    const propose = async () => {
      try {
        const next = await optimizeContextSelection(sourceRef.current.buildRequest())
        if (!cancelled) setProposal(next)
      } catch (e) {
        if (!cancelled) setError(getErrorMessage(e))
      }
      if (!cancelled) setPhase('preview')
    }
    void propose()
    return () => {
      cancelled = true
    }
  }, [pinnedKeys, proxyThreshold, strategy])

  const accept = useCallback(() => {
    if (!proposal) return
    sourceRef.current.apply(proposal.proposed_context_selections)
    setPhase('report')
  }, [proposal])
  const undo = useCallback(() => restoreRef.current?.(), [])

  return { phase, error, proposal, accept, undo }
}
