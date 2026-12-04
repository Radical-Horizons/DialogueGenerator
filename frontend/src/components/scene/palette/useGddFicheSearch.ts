/**
 * Recherche GDD de la palette (story 20.25, lot C) : appel différé de 200 ms, seule la
 * dernière réponse compte ; un échec n'affiche rien (le groupe FICHES DU GDD disparaît).
 */
import { useEffect, useState } from 'react'
import { searchGddFiches } from '../../../api/gddFiches'
import type { GddFichesSearchResponse } from '../../../types/gddFiches'
import { PALETTE_FICHES_SHOWN } from './scenePaletteModel'

export const GDD_SEARCH_DEBOUNCE_MS = 200
export const GDD_SEARCH_MIN_LENGTH = 2
/** Borne de l'API (`q` ≤ 200) : au-delà, chaque frappe prendrait un 422. */
export const GDD_SEARCH_MAX_LENGTH = 200

export interface GddFicheSearchState {
  result: GddFichesSearchResponse | null
  /** Une requête est en attente ou en vol pour le texte courant. */
  pending: boolean
}

/** `text` : requête sans le `>` ; `null` quand la palette est fermée ou en mode commandes. */
export function useGddFicheSearch(text: string | null): GddFicheSearchState {
  const query = (text?.trim() ?? '').slice(0, GDD_SEARCH_MAX_LENGTH)
  const active = query.length >= GDD_SEARCH_MIN_LENGTH
  const [state, setState] = useState<{ query: string; result: GddFichesSearchResponse | null; done: boolean }>({
    query: '',
    result: null,
    done: true,
  })

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    let cancelled = false
    const timer = window.setTimeout(() => {
      searchGddFiches(query, PALETTE_FICHES_SHOWN, controller.signal)
        .then((result) => {
          if (!cancelled) setState({ query, result, done: true })
        })
        .catch(() => {
          if (!cancelled) setState({ query, result: null, done: true })
        })
    }, GDD_SEARCH_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [active, query])

  if (!active) return { result: null, pending: false }
  // Réponse d'une autre requête : elle ne s'affiche pas sous le texte courant.
  const current = state.query === query
  return { result: current ? state.result : null, pending: !current || !state.done }
}
