/**
 * Tiroir Contexte (story 20.25) : aperçu du prompt de la prochaine suite. La cible est la
 * réplique sélectionnée, sinon l'ouverture ; la requête est celle de l'estimation de la barre
 * d'état (même fiche, modèle, budget, raisonnement), relancée 400 ms après un changement de
 * l'un d'eux ou de l'état des fiches choisies dans le GDD — jamais à la frappe. Les tokens viennent
 * du serveur, rien n'est recompté ici.
 */
import { useEffect, useMemo, useState } from 'react'
import { previewPrompt } from '../api/graph'
import { useGraphStore } from '../store/graphStore'
import type { PromptPreviewResponse } from '../types/graph'
import { useSceneFicheStatus } from './useSceneFicheStatus'
import {
  SCENE_ESTIMATE_DEBOUNCE_MS,
  buildSceneEstimateRequest,
  useOpeningNodeId,
  useSceneRequestKey,
  type SceneRequestSpec,
} from './useSceneReplyEstimate'

export interface ScenePromptPreview {
  /** Réplique dont on prépare la suite ; `null` quand la scène n'en a aucune. */
  targetId: string | null
  /** La cible est-elle l'ouverture (aucune réplique sélectionnée) ? */
  targetIsOpening: boolean
  data: PromptPreviewResponse | null
  loading: boolean
  error: boolean
}

function useTargetNodeId(): { targetId: string | null; isOpening: boolean } {
  const openingId = useOpeningNodeId()
  const selectedDialogueId = useGraphStore((s) => {
    const id = s.selectedNodeId
    if (!id) return null
    const node = s.nodes.find((n) => n.id === id)
    return node?.type === 'dialogueNode' ? id : null
  })
  return selectedDialogueId
    ? { targetId: selectedDialogueId, isOpening: selectedDialogueId === openingId }
    : { targetId: openingId, isOpening: true }
}

export function useScenePromptPreview({ enabled }: { enabled: boolean }): ScenePromptPreview {
  const { targetId, isOpening } = useTargetNodeId()
  const requestKey = useSceneRequestKey(enabled, targetId)
  const { missing, sectionsGone } = useSceneFicheStatus()
  // La requête ne dit pas qu'une fiche a quitté le GDD ; l'aperçu, lui, en dépend.
  const key = useMemo(
    () => requestKey && JSON.stringify([requestKey, [...missing].sort(), [...sectionsGone].sort()]),
    [requestKey, missing, sectionsGone],
  )
  const [result, setResult] = useState<
    { key: string; data: PromptPreviewResponse | null; error: boolean } | null
  >(null)

  useEffect(() => {
    if (!key || !requestKey) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const request = buildSceneEstimateRequest(JSON.parse(requestKey) as SceneRequestSpec)
      if (!request) {
        setResult({ key, data: null, error: true })
        return
      }
      previewPrompt(request)
        .then((data) => {
          if (!cancelled) setResult({ key, data, error: false })
        })
        .catch(() => {
          if (!cancelled) setResult({ key, data: null, error: true })
        })
    }, SCENE_ESTIMATE_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, requestKey])

  const current = key && result?.key === key ? result : null
  // Pendant le recalcul, l'aperçu précédent reste affiché : démonter les sections ferait perdre
  // le focus du bouton qui vient de déclencher le recalcul (« retirer », COMPLET/EXTRAIT).
  const shown = key && result && !result.error ? result.data : null
  return {
    targetId,
    targetIsOpening: isOpening,
    data: shown,
    loading: Boolean(key) && !current,
    error: current?.error ?? false,
  }
}
