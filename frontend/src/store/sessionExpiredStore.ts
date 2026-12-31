/**
 * Session d'un compte refusée par le serveur pendant le travail (`api/client.ts`). Le compte reste
 * affiché, avec sa saisie en attente, jusqu'à ce qu'il se reconnecte (`SessionExpiredBanner`).
 */
import { create } from 'zustand'

interface SessionExpiredState {
  expired: boolean
  setExpired: (expired: boolean) => void
}

export const useSessionExpiredStore = create<SessionExpiredState>((set) => ({
  expired: false,
  setExpired: (expired) => set({ expired }),
}))
