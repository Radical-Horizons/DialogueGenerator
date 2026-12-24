/**
 * « Nouvelle version disponible · Recharger » : après un déploiement, le nouveau service worker
 * prend la main (`autoUpdate`) mais l'onglet ouvert garde l'ancien code. On le dit, sans jamais
 * recharger de nous-mêmes : l'auteur est peut-être en train d'écrire.
 *
 * Ne pas passer par `virtual:pwa-register`, qui recharge la page seul en mode `autoUpdate`.
 */
import { toastManager } from '../components/shared/Toast'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'

const UPDATE_CHECK_MS = 60 * 60 * 1000
/** Au-delà, le journal local garde ce qui n'est pas parti : inutile de retenir l'auteur. */
export const SAVE_BEFORE_RELOAD_MS = 5_000
/** Plus long délai qu'accepte `setTimeout` : le message reste jusqu'au geste de l'auteur. */
const STAYS_UNTIL_CLOSED_MS = 2 ** 31 - 1

export async function reloadAfterSave(
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  await Promise.race([
    saveGraphBeforeLeaving().catch(() => undefined),
    new Promise((resolve) => window.setTimeout(resolve, SAVE_BEFORE_RELOAD_MS)),
  ])
  reload()
}

/** Installe la surveillance ; rend de quoi l'arrêter. */
export function watchForNewVersion(): () => void {
  const serviceWorker = navigator.serviceWorker
  // Première visite : le service worker qui s'installe est celui de la version déjà affichée.
  if (!serviceWorker?.controller) return () => undefined

  let announced = false
  const announce = () => {
    if (announced) return
    announced = true
    toastManager.show('Nouvelle version disponible.', 'info', STAYS_UNTIL_CLOSED_MS, [
      { label: 'Recharger', action: () => void reloadAfterSave(), style: 'primary' },
    ])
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
