/**
 * Dit si le GDD a changé depuis la génération d'une réplique : son empreinte enregistrée contre
 * l'empreinte courante des mêmes fiches (Story 3.9 FR19).
 *
 * L'empreinte ne couvre que le contenu des fiches du snapshot : les réglages d'affichage du
 * contexte (champs, organisation) n'y entrent pas et ne doivent pas relancer le contrôle.
 *
 * Une même sélection de fiches se demande une fois pour toutes les cartes, et se garde : le canvas
 * démonte et remonte ses cartes à chaque déplacement de la vue.
 */
import { useQuery } from '@tanstack/react-query'
import { postGddContentFingerprint } from '../api/gddContextStale'
import type { ContextSelection } from '../types/api'

const FINGERPRINT_STALE_MS = 60_000

export interface GddStaleNodeDataRef {
  contextGddContentFingerprint?: unknown
  gddContextSelectionsSnapshot?: unknown
}

function fingerprintVersion(fingerprint: string): string {
  const separatorIndex = fingerprint.indexOf(':')
  return separatorIndex === -1 ? '' : fingerprint.slice(0, separatorIndex)
}

/** Deux empreintes de versions différentes ne se comparent pas : elles diffèrent toujours. */
function isStaleFingerprint(stored: string, current: string): boolean {
  return fingerprintVersion(stored) === fingerprintVersion(current) && stored !== current
}

export function useGddStaleIndicator({
  contextGddContentFingerprint: stored,
  gddContextSelectionsSnapshot: snapshot,
}: GddStaleNodeDataRef): boolean {
  const hasSnapshot = typeof snapshot === 'object' && snapshot !== null && !Array.isArray(snapshot)
  const { data: current } = useQuery({
    queryKey: ['gdd-content-fingerprint', snapshot],
    queryFn: async () =>
      (await postGddContentFingerprint({ context_selections: snapshot as ContextSelection })).fingerprint,
    enabled: typeof stored === 'string' && stored !== '' && hasSnapshot,
    staleTime: FINGERPRINT_STALE_MS,
    retry: false,
  })
  return typeof stored === 'string' && stored !== '' && current !== undefined && isStaleFingerprint(stored, current)
}
