/**
 * Catalogue chargé une fois pour toute l'app (cache de module) et partagé par tous ses lecteurs
 * (story 20.19) : un popover, chaque rangée de puces d'une carte, le Script. Un échec se réessaie
 * au prochain lecteur monté après `RETRY_AFTER_MS`, jamais en boucle d'une carte à l'autre.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { getErrorMessage } from '../types/errors'

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface CatalogSnapshot<T> {
  status: CatalogStatus
  data: T | null
  error: string | null
}

const RETRY_AFTER_MS = 30_000

export interface CatalogResource<T> {
  /** `enabled` faux : lit l'état sans déclencher de chargement. */
  useCatalog: (enabled?: boolean) => CatalogSnapshot<T>
  load: () => void
  /** Charge (si besoin) et attend la fin du chargement : préchargement, tests. */
  ensureLoaded: () => Promise<CatalogSnapshot<T>>
  getSnapshot: () => CatalogSnapshot<T>
  /** Tests : oublie le catalogue chargé. */
  reset: () => void
}

export function createCatalogResource<T>(fetcher: () => Promise<T>): CatalogResource<T> {
  const idle: CatalogSnapshot<T> = { status: 'idle', data: null, error: null }
  let snapshot = idle
  let failedAt = 0
  let generation = 0
  let inflight: Promise<void> | null = null
  const listeners = new Set<() => void>()

  const publish = (next: CatalogSnapshot<T>) => {
    snapshot = next
    listeners.forEach((listener) => listener())
  }

  const load = () => {
    if (snapshot.status === 'loading' || snapshot.status === 'ready') return
    if (snapshot.status === 'error' && Date.now() - failedAt < RETRY_AFTER_MS) return
    const mine = ++generation
    publish({ status: 'loading', data: null, error: null })
    // Une erreur levée avant toute promesse devient un échec du chargement, pas une exception de rendu.
    inflight = new Promise<T>((resolve) => resolve(fetcher())).then(
      (data) => {
        if (mine === generation) publish({ status: 'ready', data, error: null })
      },
      (err: unknown) => {
        if (mine !== generation) return
        failedAt = Date.now()
        publish({ status: 'error', data: null, error: getErrorMessage(err, 'Catalogue indisponible') })
      },
    )
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getSnapshot = () => snapshot

  function useCatalog(enabled = true): CatalogSnapshot<T> {
    const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    useEffect(() => {
      if (enabled) load()
    }, [enabled])
    return current
  }

  const ensureLoaded = async (): Promise<CatalogSnapshot<T>> => {
    load()
    if (snapshot.status === 'loading' && inflight) await inflight
    return snapshot
  }

  return {
    useCatalog,
    load,
    ensureLoaded,
    getSnapshot,
    reset: () => {
      generation += 1
      failedAt = 0
      publish(idle)
    },
  }
}
