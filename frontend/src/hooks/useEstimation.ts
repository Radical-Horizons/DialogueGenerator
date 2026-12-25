/**
 * Hook unifié d'estimation (tokens + coût) pour tous les flux de génération.
 * Un seul point d'entrée : graphe (nœud) ou dialogue complet.
 */
import { useState, useCallback, useEffect, useRef } from 'react'
import { estimateCost } from '../api/graph'
import { estimateTokens } from '../api/dialogues'
import { getBudget } from '../api/costs'
import type { EstimateCostRequest, EstimateCostResponse } from '../types/graph'
import type { EstimateTokensRequest, EstimateTokensResponse } from '../types/api'
import type { EstimationResult, EstimationState } from '../types/estimation'
import { getErrorMessage } from '../types/errors'

const DEBOUNCE_MS = 400

/** Payload graphe (nœud). */
export interface EstimationInputGraph {
  type: 'graph'
  request: EstimateCostRequest | null
}

/** Payload dialogue complet. */
export interface EstimationInputDialogue {
  type: 'dialogue'
  request: EstimateTokensRequest | null
}

export type EstimationInput = EstimationInputGraph | EstimationInputDialogue

function mapGraphResponse(res: EstimateCostResponse): EstimationResult {
  return {
    prompt_tokens: res.prompt_tokens,
    completion_tokens: res.completion_tokens,
    estimated_cost_eur: res.estimated_cost_eur,
    provider: res.provider,
    model_id: res.model_id,
    alternative_provider: res.alternative_provider,
    alternative_cost_eur: res.alternative_cost_eur,
    cost_difference_pct: res.cost_difference_pct,
    per_node_breakdown: res.per_node_breakdown,
  }
}

function mapDialogueResponse(res: EstimateTokensResponse): EstimationResult {
  return {
    prompt_tokens: res.token_count,
    completion_tokens: res.completion_tokens ?? 0,
    estimated_cost_eur: res.estimated_cost_eur ?? null,
  }
}

export interface UseEstimationReturn {
  result: EstimationResult | null
  state: EstimationState
  error: string | null
  runEstimate: () => Promise<void>
  budgetExceeded: boolean
  budgetWarning90: boolean
}

/**
 * Un seul hook pour l'estimation : graphe ou dialogue.
 * Déclenchement manuel + debounce automatique quand le request change.
 */
export function useEstimation(input: EstimationInput): UseEstimationReturn {
  const [result, setResult] = useState<EstimationResult | null>(null)
  const [state, setState] = useState<EstimationState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [budgetExceeded, setBudgetExceeded] = useState(false)
  const [budgetWarning90, setBudgetWarning90] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Demande en cours : une réponse arrivée après une autre demande, ou écran fermé, ne compte plus. */
  const latestRunRef = useRef(0)

  const runEstimate = useCallback(async () => {
    if (!input.request) return
    const run = ++latestRunRef.current
    const isLatest = () => latestRunRef.current === run

    if (input.type === 'graph') {
      setState('loading')
      setError(null)
      setResult(null)
      setBudgetExceeded(false)
      setBudgetWarning90(false)
      try {
        const data = await estimateCost(input.request)
        if (!isLatest()) return
        setResult(mapGraphResponse(data))
        setState('success')
        const budget = await getBudget()
        if (!isLatest()) return
        const projected = budget.amount + data.estimated_cost_eur
        const pct = budget.quota > 0 ? (projected / budget.quota) * 100 : 0
        setBudgetExceeded(pct >= 100)
        setBudgetWarning90(pct >= 90 && pct < 100)
      } catch (err) {
        if (!isLatest()) return
        setState('error')
        setError(getErrorMessage(err, 'Erreur estimation'))
      }
      return
    }

    if (input.type === 'dialogue') {
      setState('loading')
      setError(null)
      setResult(null)
      try {
        const data = await estimateTokens(input.request)
        if (!isLatest()) return
        setResult(mapDialogueResponse(data))
        setState('success')
      } catch (err) {
        if (!isLatest()) return
        setState('error')
        setError(getErrorMessage(err, 'Erreur estimation'))
      }
    }
  }, [input.type, input.request])

  useEffect(
    () => () => {
      latestRunRef.current += 1
    },
    [],
  )

  useEffect(() => {
    if (!input.request) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      void runEstimate()
    }, DEBOUNCE_MS)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [input.type, input.request, runEstimate])

  return { result, state, error, runEstimate, budgetExceeded, budgetWarning90 }
}
