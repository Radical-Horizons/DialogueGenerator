/**
 * Échec d'une lecture, tenu pendant le réessai : `RetryNotice` garde sa place, et son bouton le focus.
 * Le chargeur efface son erreur dès qu'il repart ; l'écran, lui, attend la réponse.
 */
import { useState } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { failureMessage } from '../types/errors'

/**
 * @param failure - Échec rendu par le chargeur ; `null` sans échec, ou réessai parti.
 * @param pending - Lecture en cours.
 * @param scope - Ce qu'on lit : l'échec d'une scène ne passe pas à une autre.
 */
export function useHeldFailure<T>(failure: T | null, pending: boolean, scope: unknown = null): T | null {
  const [held, setHeld] = useState({ scope, failure })
  const previous = held.scope === scope ? held.failure : null
  const shown = pending ? (failure ?? previous) : failure
  if (held.scope !== scope || held.failure !== shown) setHeld({ scope, failure: shown })
  return shown
}

type ReadingQuery = Pick<UseQueryResult, 'isError' | 'error' | 'isFetching' | 'isLoading'>

/**
 * Première lecture ou réessai en cours. `isFetching` ne se lit qu'en échec : React Query redessine l'écran à chaque
 * changement d'un champ lu, donc à chaque relecture en arrière-plan.
 */
export function isRetrying(query: ReadingQuery): boolean {
  return query.isError ? query.isFetching : query.isLoading
}

/** Même tenue pour une lecture de React Query, qui oublie son erreur dès `refetch`. */
export function useQueryFailure(
  what: string,
  query: ReadingQuery,
  scope: unknown = null,
): string | null {
  return useHeldFailure(query.isError ? failureMessage(what, query.error) : null, isRetrying(query), scope)
}
