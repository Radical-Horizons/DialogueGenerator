/**
 * Système de toast notifications.
 */
/* eslint-disable react-refresh/only-export-components */
import { useState, useCallback, useEffect } from 'react'
import { theme } from '../../theme'
import { isMotionReduced } from '../../utils/appearance'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'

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

interface ToastProps {
  toast: Toast
  onRemove: (id: string) => void
}

/** Durée d'affichage : celle demandée, sinon 30 s pour une erreur (pour être bien vue), 5 s sinon. */
export function toastDurationMs(toast: Pick<Toast, 'type' | 'duration'>): number {
  return toast.duration ?? (toast.type === 'error' ? 30000 : 5000)
}

/** Retire le toast à la fin de sa durée. */
export function useToastExpiry(toast: Toast, onRemove: (id: string) => void): void {
  useEffect(() => {
    const duration = toastDurationMs(toast)
    const timer = setTimeout(() => {
      onRemove(toast.id)
    }, duration)

    return () => clearTimeout(timer)
  }, [toast, onRemove])
}

const COUNTDOWN_KEYFRAMES = '@keyframes dgToastCountdown { from { width: 100%; } to { width: 0%; } }'

/**
 * Barre de décompte d'un toast d'annulation (board `Gestes` n° 02) : 2 px d'accent qui se vident
 * sur la durée du toast. En mouvement réduit, elle reste pleine et immobile.
 */
/** Charte : aucun chiffre en sans-serif. Les nombres d'un message (« 2 répliques supprimées ») passent en mono. */
export function ToastMessageText({ message }: { message: string }) {
  return (
    <>
      {message.split(/(\d+)/).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} data-testid="toast-number" style={{ fontFamily: redesignFont.mono }}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  )
}

export function ToastCountdownBar({ durationMs }: { durationMs: number }) {
  const [still] = useState(isMotionReduced)
  return (
    <>
      {!still && <style>{COUNTDOWN_KEYFRAMES}</style>}
      <span
        aria-hidden="true"
        data-testid="toast-countdown"
        data-still={still ? 'true' : undefined}
        style={{
          position: 'absolute',
          left: 0,
          bottom: 0,
          height: 2,
          width: '100%',
          background: redesignAccent.base,
          opacity: 0.6,
          pointerEvents: 'none',
          animation: still ? 'none' : `dgToastCountdown ${durationMs}ms linear forwards`,
        }}
      />
    </>
  )
}

function ToastComponent({ toast, onRemove }: ToastProps) {
  useToastExpiry(toast, onRemove)

  const dotColor = {
    success: theme.state.success.color,
    error: theme.state.error.color,
    warning: theme.state.warning.color,
    info: theme.state.info.color,
  }[toast.type]
  const heading = toast.type === 'error' ? 'Erreur' : toast.type === 'warning' ? 'Avertissement' : ''
  const hasHeading = heading !== '' || toast.count > 1
  const isError = toast.type === 'error'

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: `${redesignSpacing.sm}px`,
        padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
        marginBottom: `${redesignSpacing.sm}px`,
        minWidth: isError ? '400px' : '300px',
        maxWidth: isError ? '600px' : '500px',
        backgroundColor: theme.background.elevated,
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: `${redesignRadius.control}px`,
        boxShadow: theme.shadow.card,
        animation: 'toastFadeIn var(--dg-motion-base, 160ms) ease-out',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {toast.countdown && <ToastCountdownBar durationMs={toastDurationMs(toast)} />}
      {/* Le point s'aligne sur la première ligne : titre mono si présent, sinon le message. */}
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: dotColor,
          flexShrink: 0,
          marginTop: hasHeading ? 5 : 7,
        }}
      />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: `${redesignSpacing.xs}px` }}>
        {hasHeading && (
          <div
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: redesignText.secondary,
            }}
          >
            {heading}
            {toast.count > 1 ? ` (x${toast.count})` : ''}
          </div>
        )}
        <span
          style={{
            fontSize: '13px',
            lineHeight: 1.5,
            color: redesignText.body,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          <ToastMessageText message={toast.message} />
        </span>
        {toast.actions && toast.actions.length > 0 && (
          <div style={{ display: 'flex', gap: `${redesignSpacing.xs}px`, marginTop: `${redesignSpacing.xs}px` }}>
            {toast.actions.map((action, index) => (
              <button
                key={index}
                onClick={() => {
                  action.action()
                  onRemove(toast.id)
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = redesignHairline.rowHover
                  e.currentTarget.style.borderColor = theme.button.default.hover.border
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent'
                  e.currentTarget.style.borderColor = theme.button.default.border
                }}
                style={{
                  height: 28,
                  padding: `0 ${redesignSpacing.sm}px`,
                  border: `1px solid ${theme.button.default.border}`,
                  borderRadius: `${redesignRadius.control}px`,
                  backgroundColor: 'transparent',
                  color: action.style === 'primary' ? redesignText.strong : redesignText.body,
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: action.style === 'primary' ? 600 : 500,
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: `${redesignSpacing.sm}px`,
                }}
              >
                {action.label}
                {action.hint && (
                  <span
                    style={{
                      fontFamily: redesignFont.mono,
                      fontSize: '10px',
                      fontWeight: 400,
                      letterSpacing: '0.05em',
                      color: redesignText.secondary,
                    }}
                  >
                    {action.hint}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        onClick={() => onRemove(toast.id)}
        style={{
          background: 'none',
          border: 'none',
          color: redesignText.muted,
          cursor: 'pointer',
          fontSize: '16px',
          lineHeight: 1,
          padding: 0,
          flexShrink: 0,
        }}
        aria-label="Fermer"
      >
        ×
      </button>
    </div>
  )
}

let toastIdCounter = 0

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

export function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([])

  useEffect(() => {
    return toastManager.subscribe((all) => setToasts(all.filter((toast) => !toast.placement)))
  }, [])

  const handleRemove = useCallback((id: string) => {
    toastManager.remove(id)
  }, [])

  if (toasts.length === 0) return null

  return (
    <div
      style={{
        position: 'fixed',
        top: '1rem',
        right: '1rem',
        zIndex: 10000,
        pointerEvents: 'none',
      }}
    >
      <style>
        {`
          @keyframes toastFadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
          }
        `}
      </style>
      <div style={{ pointerEvents: 'auto' }}>
        {toasts.map((toast) => (
          <ToastComponent key={toast.id} toast={toast} onRemove={handleRemove} />
        ))}
      </div>
    </div>
  )
}

/** Type de la fonction retournée par useToast, pour typage des hooks qui la reçoivent en paramètre. */
export type UseToastFn = (
  message: string,
  type?: ToastType,
  duration?: number,
  actions?: ToastAction[],
  options?: ToastOptions
) => string

export function useToast() {
  return useCallback<UseToastFn>(
    (
      message: string,
      type: ToastType = 'info',
      duration?: number,
      actions?: ToastAction[],
      options?: ToastOptions
    ) => {
      return options
        ? toastManager.show(message, type, duration, actions, options)
        : toastManager.show(message, type, duration, actions)
    },
    []
  )
}

