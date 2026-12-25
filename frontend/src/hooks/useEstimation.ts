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

export interface EstimationRunner extends UseEstimationReturn {
  /** Relance l'attente ; la requête se lit à l'échéance et ne repart que si elle a changé. */
  schedule: (read: () => EstimationInput) => void
  /** Annule l'attente ; la même requête, redemandée ensuite, repart. */
  cancel: () => void
}

/**
 * Estimation 400 ms après la dernière demande, sans rendu entre-temps : pour une requête qui se lit
 * dans un store et change à chaque frappe.
 */
export function useEstimationRunner(): EstimationRunner {
  const [result, setResult] = useState<EstimationResult | null>(null)
  const [budgetExceeded, setBudgetExceeded] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Demande en cours : une réponse arrivée après une autre demande, ou écran fermé, ne compte plus. */
  const latestRunRef = useRef(0)

  const runEstimate = useCallback(async (input: EstimationInput) => {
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
  }, [])

  const sentRef = useRef<string | null>(null)

  const schedule = useCallback(
    (read: () => EstimationInput) => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null
        const input = read()
        const json = input.request ? JSON.stringify(input) : null
        if (json === sentRef.current) return
        sentRef.current = json
        void runEstimate(input)
      }, DEBOUNCE_MS)
    },
    [runEstimate],
  )

  const cancel = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = null
    sentRef.current = null
  }, [])

  useEffect(
    () => () => {
      latestRunRef.current += 1
      cancel()
    },
    [cancel],
  )

  return { result, budgetExceeded, schedule, cancel }
}

/** {@link useEstimationRunner} pour une requête connue au rendu. */
export function useEstimation({ type, request }: EstimationInput): UseEstimationReturn {
  const { result, budgetExceeded, schedule, cancel } = useEstimationRunner()

  useEffect(() => {
    if (request) schedule(() => ({ type, request }) as EstimationInput)
    else cancel()
  }, [type, request, schedule, cancel])

  return { result, budgetExceeded }
}
