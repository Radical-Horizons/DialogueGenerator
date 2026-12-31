/**
 * Lectures de l'app (React Query). Un refus du serveur (4xx) se dit tout de suite ; une panne, après une
 * seule relance. `networkMode: 'always'` : l'app est aussi servie en local, où une coupure du Wi-Fi ne
 * coupe pas le serveur ; par défaut, React Query mettrait lectures et actions en pause.
 */
import { QueryClient } from '@tanstack/react-query'
import { readApiError } from '../types/errors'

const MAX_RETRIES = 1

function retryRead(failureCount: number, error: unknown): boolean {
  const { status } = readApiError(error)
  const refused = status !== undefined && status >= 400 && status < 500
  return !refused && failureCount < MAX_RETRIES
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // `networkMode: 'always'` coupe d'office la relecture au retour du réseau, utile en ligne.
      queries: { retry: retryRead, networkMode: 'always', refetchOnReconnect: true },
      mutations: { networkMode: 'always' },
    },
  })
}
