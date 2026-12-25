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

export interface EstimationResult {
  prompt_tokens: number
  completion_tokens: number
  /** `null` si le serveur ne le donne pas (flux dialogue). */
  estimated_cost_eur: number | null
}

function mapGraphResponse(res: EstimateCostResponse): EstimationResult {
  return {
    prompt_tokens: res.prompt_tokens,
    completion_tokens: res.completion_tokens,
    estimated_cost_eur: res.estimated_cost_eur,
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
  /** `null` tant qu'aucune réponse n'est arrivée, ou si l'estimation a échoué. */
  result: EstimationResult | null
  budgetExceeded: boolean
}

/**
 * Un seul hook pour l'estimation, graphe ou dialogue : relancée 400 ms après le dernier
 * changement de la requête.
 */
export function useEstimation(input: EstimationInput): UseEstimationReturn {
  const [result, setResult] = useState<EstimationResult | null>(null)
  const [budgetExceeded, setBudgetExceeded] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Demande en cours : une réponse arrivée après une autre demande, ou écran fermé, ne compte plus. */
  const latestRunRef = useRef(0)

  const runEstimate = useCallback(async () => {
    if (!input.request) return
    const run = ++latestRunRef.current
    const isLatest = () => latestRunRef.current === run

    if (input.type === 'graph') {
      setResult(null)
      setBudgetExceeded(false)
      try {
        const data = await estimateCost(input.request)
        if (!isLatest()) return
        setResult(mapGraphResponse(data))
        const budget = await getBudget()
        if (!isLatest()) return
        const projected = budget.amount + data.estimated_cost_eur
        setBudgetExceeded(budget.quota > 0 && projected >= budget.quota)
      } catch {
        // Estimation indisponible : l'emplacement s'affiche sans elle.
      }
      return
    }

    if (input.type === 'dialogue') {
      setResult(null)
      try {
        const data = await estimateTokens(input.request)
        if (!isLatest()) return
        setResult(mapDialogueResponse(data))
      } catch {
        // Estimation indisponible : l'emplacement s'affiche sans elle.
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

  return { result, budgetExceeded }
}
