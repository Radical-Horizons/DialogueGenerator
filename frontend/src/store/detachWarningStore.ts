/**
 * Question posée avant une génération qui détacherait les suites d'une réplique (Régénérer,
 * Variante, Réessayer) : rien ne part au modèle tant que l'auteur n'a pas répondu. Affichée par
 * `DetachWarning`.
 */
import { create } from 'zustand'

export interface DetachQuestion {
  /** Répliques que la réplique relie aujourd'hui et que la nouvelle version ne reliera plus. */
  count: number
  /** Revenir à la version actuelle rend ces liens. */
  reversible: boolean
}

interface DetachWarningState {
  question: DetachQuestion | null
  /** Vrai si l'auteur accepte ; faux s'il annule ou si une question attend déjà. */
  ask: (question: DetachQuestion) => Promise<boolean>
  answer: (accepted: boolean) => void
}

let settle: ((accepted: boolean) => void) | null = null

export const useDetachWarningStore = create<DetachWarningState>((set) => ({
  question: null,

  ask: (question) => {
    if (settle) return Promise.resolve(false)
    set({ question })
    return new Promise((resolve) => {
      settle = resolve
    })
  },

  answer: (accepted) => {
    const resolve = settle
    settle = null
    set({ question: null })
    resolve?.(accepted)
  },
}))
