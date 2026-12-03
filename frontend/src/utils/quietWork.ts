/**
 * Travaux qui peuvent attendre une pause de l'auteur (Story 20.2, prototype de cartes).
 * À 500 répliques, la validation d'après enregistrement bloquait le fil principal 30 à 100 ms
 * après chaque glisser et chaque frappe. L'enregistrement automatique
 * n'est pas différé.
 */
export const QUIET_WORK_DELAY_MS = 1000

export interface QuietTask {
  /** Remplace le travail en attente et relance le délai. */
  schedule: (work: () => void) => void
  /** Exécute tout de suite le travail en attente. */
  flush: () => void
}

export function createQuietTask(quietMs: number, maxWaitMs = Number.POSITIVE_INFINITY): QuietTask {
  let work: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let since = 0
  const flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const next = work
    work = null
    next?.()
  }
  return {
    flush,
    schedule: (next) => {
      if (work === null) since = Date.now()
      work = next
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(flush, Math.max(0, Math.min(quietMs, since + maxWaitMs - Date.now())))
    },
  }
}
