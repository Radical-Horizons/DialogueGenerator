/**
 * « Nouvelle version disponible · Recharger » : après un déploiement, le nouveau service worker
 * prend la main (`autoUpdate`) mais l'onglet ouvert garde l'ancien code. On le dit, sans
 * recharger de nous-mêmes : l'auteur est peut-être en train d'écrire. Seul un morceau introuvable
 * recharge la page tout seul, et jamais s'il y a de quoi perdre (`lazyWithReload.ts`).
 *
 * Ne pas passer par `virtual:pwa-register`, qui recharge la page seul en mode `autoUpdate`.
 */
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'

const UPDATE_CHECK_MS = 60 * 60 * 1000
/** Au-delà, le journal local garde ce qui n'est pas parti : inutile de retenir l'auteur. */
export const SAVE_BEFORE_RELOAD_MS = 5_000

export async function reloadAfterSave(
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  await Promise.race([
    saveGraphBeforeLeaving().catch(() => undefined),
    new Promise((resolve) => window.setTimeout(resolve, SAVE_BEFORE_RELOAD_MS)),
  ])
  reload()
}

/** Appelle `onNewVersion` une fois, quand une version plus récente a pris la main ; rend de quoi arrêter. */
export function watchForNewVersion(onNewVersion: () => void): () => void {
  const serviceWorker = navigator.serviceWorker
  // Première visite : le service worker qui s'installe est celui de la version déjà affichée.
  if (!serviceWorker?.controller) return () => undefined

  let announced = false
  const announce = () => {
    if (announced) return
    announced = true
    onNewVersion()
  }
  const check = () => {
    if (document.visibilityState !== 'visible') return
    void serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => undefined) // Hors ligne : on revérifiera au prochain retour sur l'onglet.
  }

  serviceWorker.addEventListener('controllerchange', announce)
  document.addEventListener('visibilitychange', check)
  const timer = window.setInterval(check, UPDATE_CHECK_MS)
  return () => {
    serviceWorker.removeEventListener('controllerchange', announce)
    document.removeEventListener('visibilitychange', check)
    window.clearInterval(timer)
  }
}
