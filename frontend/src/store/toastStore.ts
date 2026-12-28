/** Toasts affichés et gestes pour en montrer ; rendus par `components/shared/Toast.tsx` et `SceneToastRegion`. */
import { announce } from './announcerStore'

export type ToastType = 'success' | 'error' | 'info' | 'warning'

export interface ToastAction {
  label: string
  action: () => void
  style?: 'primary' | 'secondary'
  /** Raccourci équivalent, en mono dans le bouton (board `Gestes` n° 02 : « Annuler CTRL+Z »). */
  hint?: string
}

/**
 * `scene` : région de toasts de la scène, en bas de la surface d'écriture (boards `Etats` 04 et
 * `Gestes` 02), tant qu'une région est montée ; sinon le conteneur global, en haut à droite.
 */
export type ToastPlacement = 'scene'

/**
 * Durée d'un toast d'annulation (« Réponse supprimée · Annuler », story 20.18 lot C) : assez pour
 * lire puis viser « Annuler » ; CTRL+Z reste valable après.
 */
export const UNDO_TOAST_MS = 6000

export interface ToastOptions {
  placement?: ToastPlacement
  /** Annonce d'état en mono capitales, une ligne par `\n` (board `Etats` 04). */
  mono?: boolean
  /** Barre de décompte de 2 px sur la durée du toast (board `Gestes` n° 02). */
  countdown?: boolean
  /** L'événement a déjà son annonce (échec d'enregistrement) : le toast se voit, il n'est pas lu en plus. */
  silent?: boolean
}

export interface Toast {
  id: string
  message: string
  type: ToastType
  duration?: number
  actions?: ToastAction[]
  count: number
  /** Résolu à l'affichage : absent = conteneur global. */
  placement?: ToastPlacement
  mono?: boolean
  countdown?: boolean
}

/** Durée d'affichage : celle demandée, sinon 30 s pour une erreur (pour être bien vue), 5 s sinon. */
export function toastDurationMs(toast: Pick<Toast, 'type' | 'duration'>): number {
  return toast.duration ?? (toast.type === 'error' ? 30000 : 5000)
}

let toastIdCounter = 0

const SPOKEN_PREFIX: Partial<Record<ToastType, string>> = { error: 'Erreur : ', warning: 'Avertissement : ' }

class ToastManager {
  private listeners: Set<(toasts: Toast[]) => void> = new Set()
  private toasts: Toast[] = []
  private sceneRegions = 0

  subscribe(listener: (toasts: Toast[]) => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify() {
    this.listeners.forEach((listener) => listener([...this.toasts]))
  }

  /**
   * Une région de toasts de la scène vient de se monter ; la fonction rendue la retire. La
   * dernière retirée renvoie ses toasts encore affichés au conteneur global.
   */
  /** Une région de toasts de la scène est montée (`SceneToastRegion`). */
  hasSceneRegion(): boolean {
    return this.sceneRegions > 0
  }

  registerSceneRegion(): () => void {
    this.sceneRegions += 1
    let registered = true
    return () => {
      if (!registered) return
      registered = false
      this.sceneRegions -= 1
      if (this.sceneRegions > 0 || !this.toasts.some((toast) => toast.placement)) return
      this.toasts = this.toasts.map((toast) => {
        const global = { ...toast }
        delete global.placement
        return global
      })
      this.notify()
    }
  }

  show(
    message: string,
    type: ToastType = 'info',
    duration?: number,
    actions?: ToastAction[],
    options?: ToastOptions,
  ) {
    if (!options?.silent) announce(`${SPOKEN_PREFIX[type] ?? ''}${message}`, 'toast', { urgent: type === 'error' })
    const placement = options?.placement && this.sceneRegions > 0 ? options.placement : undefined
    if (!actions || actions.length === 0) {
      const existingToast = this.toasts.find(
        (toast) => toast.message === message && toast.type === type && toast.placement === placement,
      )
      if (existingToast) {
        this.toasts = this.toasts.map((toast) =>
          toast.id === existingToast.id
            ? { ...toast, count: toast.count + 1, duration }
            : toast
        )
        this.notify()
        return existingToast.id
      }
    }

    const toast: Toast = {
      id: `toast-${toastIdCounter++}`,
      message,
      type,
      duration,
      actions,
      count: 1,
      ...(placement ? { placement } : {}),
      ...(options?.mono ? { mono: true } : {}),
      ...(options?.countdown ? { countdown: true } : {}),
    }
    this.toasts.push(toast)
    this.notify()
    return toast.id
  }

  remove(id: string) {
    this.toasts = this.toasts.filter((t) => t.id !== id)
    this.notify()
  }

  clear() {
    this.toasts = []
    this.notify()
  }

  getToasts(): Toast[] {
    return [...this.toasts]
  }
}

export const toastManager = new ToastManager()

/** Type de la fonction retournée par useToast, pour typage des hooks qui la reçoivent en paramètre. */
export type UseToastFn = (
  message: string,
  type?: ToastType,
  duration?: number,
  actions?: ToastAction[],
  options?: ToastOptions
) => string
