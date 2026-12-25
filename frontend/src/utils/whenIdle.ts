/** Au plus tard après ce délai : un poste chargé n'a parfois aucun temps mort. */
const IDLE_MAX_WAIT_MS = 3_000
/** Safari n'a pas `requestIdleCallback`. */
const IDLE_FALLBACK_MS = 1_000

/** Exécute `run` quand le navigateur n'a plus rien d'urgent ; rend de quoi annuler. */
export function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = window.setTimeout(run, IDLE_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }
  const id = window.requestIdleCallback(run, { timeout: IDLE_MAX_WAIT_MS })
  return () => window.cancelIdleCallback(id)
}
