/**
 * Seule porte des imports différés. Un morceau introuvable (déploiement pendant que l'onglet est
 * ouvert, coupure) recharge la page une fois, texte enregistré ou copié sur ce poste ; au second
 * échec, `ChunkLoadError` monte à l'ErrorBoundary. Hors ligne, jamais de rechargement.
 */
import { createElement, lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react'
import { wouldLoseSelectionLot } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { useRewriteStore } from '../store/rewriteStore'
import { useSceneReviewStore } from '../store/sceneReviewStore'
import { useSceneSearchStore } from '../store/sceneSearchStore'
import { areInstructionsKept } from '../store/writeSlot/persistence'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { ChunkLoadError } from './chunkLoadError'
import { useJournalAvailability } from './graphJournal'
import { logger } from './logging'
import { reloadAfterSave } from './newVersionNotice'
import { isPageUnloading } from './pageUnload'

const SERVER_CHECK_MS = 5_000

const reloadKey = (chunk: string) =>
  `dialogueGenerator.chunkReload.${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}.${chunk}`

/** Vrai une seule fois par morceau. Stockage refusé : faux, sinon la page se rechargerait sans fin. */
function claimReload(chunk: string): boolean {
  const key = reloadKey(chunk)
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, '1')
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function forgetReload(chunk: string): void {
  try {
    sessionStorage.removeItem(reloadKey(chunk))
  } catch {
    // Stockage refusé : rien n'a été noté.
  }
}

/** `navigator.onLine` reste vrai sur un réseau sans accès au serveur : on le demande au serveur. */
export async function isServerReachable(): Promise<boolean> {
  if (navigator.onLine === false) return false
  try {
    // HEAD : le service worker ne répond qu'aux GET, il ne peut pas répondre à la place du serveur.
    await fetch('/', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(SERVER_CHECK_MS) })
    return true
  } catch {
    return false
  }
}

/** Résultat payé, en route ou reçu, qui ne vit que dans la page : génération du graphe, fiches, réécriture, relecture. */
function holdsPaidResult(): boolean {
  const { runs, received } = useSceneSearchStore.getState()
  const rewrite = useRewriteStore.getState().active?.status
  const review = useSceneReviewStore.getState()
  return (
    useGraphStore.getState().isGenerating ||
    wouldLoseSelectionLot() ||
    Object.keys(runs).length > 0 ||
    Object.keys(received).length > 0 ||
    rewrite === 'loading' ||
    rewrite === 'proposal' ||
    review.status === 'loading' ||
    review.notes.length > 0
  )
}

/** Vrai si recharger la page perdrait une saisie que rien ne garde, ou un résultat déjà payé. */
export function wouldLoseText(): boolean {
  const unsaved = useGraphStore.getState().hasUnsavedChanges && !useJournalAvailability.getState().available
  return unsaved || !areInstructionsKept(useWriteSlotStore.getState().instructions) || holdsPaidResult()
}

async function reloadOnce(chunk: string): Promise<boolean> {
  if (!(await isServerReachable()) || !claimReload(chunk)) return false
  let reloading = false
  await reloadAfterSave(() => {
    if (wouldLoseText()) return
    reloading = true
    window.location.reload()
  })
  if (!reloading) forgetReload(chunk)
  return reloading
}

/** Import différé d'autre chose qu'un composant (une bibliothèque). */
export async function importWithReload<T>(chunk: string, load: () => Promise<T>): Promise<T> {
  try {
    const loaded = await load()
    forgetReload(chunk)
    return loaded
  } catch (error) {
    // La page s'en va : l'attente en cours reste à l'écran, pas un message d'erreur.
    if (isPageUnloading()) return new Promise<never>(() => undefined)
    logger.warn(`Morceau « ${chunk} » introuvable`, {
      context: { cause: error instanceof Error ? error.message : String(error) },
    })
    if (await reloadOnce(chunk)) return new Promise<never>(() => undefined)
    throw new ChunkLoadError(chunk, error)
  }
}

export type LazyPart<P> = ComponentType<P> & {
  /** Télécharge d'avance : l'ouverture se fait alors sans attente. Un échec se tait, l'ouverture le traitera. */
  preload: () => Promise<void>
}

function createPart<P extends object>(
  chunk: string,
  load: () => Promise<ComponentType<P>>,
  wrap: (part: ReactNode) => ReactNode,
): LazyPart<P> {
  const lazyComponent = () =>
    lazy(async () => {
      try {
        const component = await importWithReload(chunk, load)
        current = component
        return { default: component }
      } catch (error) {
        // `React.lazy` garde son échec pour toujours : l'ErrorBoundary en demande un neuf.
        if (error instanceof ChunkLoadError) error.release = () => void (current = lazyComponent())
        throw error
      }
    }) as unknown as ComponentType<P>
  let current: ComponentType<P> = lazyComponent()

  function Part(props: P) {
    // Figé au montage : passer de l'attente au composant chargé démonterait la vue ouverte.
    const [component] = useState(() => current)
    return wrap(createElement(component, props))
  }
  return Object.assign(Part, {
    preload: async () => {
      try {
        current = await load()
      } catch {
        // Traité à l'ouverture.
      }
    },
  })
}

/**
 * Vue, tiroir ou fenêtre chargés à l'ouverture, avec leur propre `Suspense`. Jamais sans : l'attente
 * remonterait à une frontière placée au-dessus de `GraphEditor`, React nettoierait ses effets, le
 * graphe serait cru quitté et un texte payé ne se poserait plus.
 */
export function lazyWithReload<P extends object>(
  chunk: string,
  load: () => Promise<ComponentType<P>>,
  fallback: ReactNode,
): LazyPart<P> {
  return createPart(chunk, load, (part) => createElement(Suspense, { fallback }, part))
}

/** Écran d'une route : l'attente est celle du `Suspense` des routes, qui garde l'écran quitté affiché. */
export function lazyPage<P extends object>(chunk: string, load: () => Promise<ComponentType<P>>): LazyPart<P> {
  return createPart(chunk, load, (part) => part)
}
