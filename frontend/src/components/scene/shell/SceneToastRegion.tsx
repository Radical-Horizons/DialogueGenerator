/**
 * Région de toasts de la scène (story 20.10) : centrée en bas de la surface d'écriture, au-dessus
 * de la barre d'état (boards `Etats` 04 et `Gestes` 02). Elle reçoit les toasts demandés avec
 * `placement: 'scene'` tant qu'elle est montée ; sans elle, ils vont au conteneur global.
 * Leur lecture par un lecteur d'écran part de `toastManager.show` (`announcerStore`).
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { layer } from '../../../theme/layers'
import { useToastExpiry } from '../../../hooks/useToast'
import { ToastCountdownBar, ToastMessageText } from '../../shared/Toast'
import { toastDurationMs, toastManager, type Toast } from '../../../store/toastStore'
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'

const toastStyle: CSSProperties = {
  pointerEvents: 'auto',
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  borderRadius: redesignRadius.node,
  background: redesignSurface.nodeHeader,
  border: `1px solid ${redesignHairline.strong}`,
  whiteSpace: 'nowrap',
  maxWidth: '100%',
  overflow: 'hidden',
}

/** « SCÈNE MODIFIÉE AILLEURS / LES DEUX VERSIONS SONT RÉUNIES » : point d'accent, lignes mono. */
function MonoAnnouncement({ toast }: { toast: Toast }) {
  const [first, ...rest] = toast.message.split('\n')
  return (
    <div data-testid="scene-toast" style={{ ...toastStyle, gap: 11, padding: '9px 14px' }}>
      <span
        aria-hidden="true"
        style={{ flex: 'none', width: 6, height: 6, borderRadius: 99, background: redesignAccent.base }}
      />
      <span
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.06em',
          lineHeight: 1.6,
          color: redesignText.strong,
        }}
      >
        {first}
        {rest.map((line) => (
          <span key={line} style={{ display: 'block', color: redesignText.secondary }}>
            {line}
          </span>
        ))}
      </span>
    </div>
  )
}

/**
 * « Réponse supprimée · Annuler CTRL+Z » : message, puis les actions en lien d'accent ; un toast
 * d'annulation porte sa barre de décompte (story 20.18 lot C).
 */
function MessageToast({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  // Au téléphone, « Annuler » est le seul moyen tactile de défaire une suppression : cible de 44 px.
  const phone = useScenePhone()
  return (
    <div
      data-testid="scene-toast"
      style={{
        ...toastStyle,
        position: 'relative',
        height: phone ? SCENE_TOUCH_TARGET_PX : 40,
        gap: 14,
        padding: '0 5px 0 14px',
      }}
    >
      {toast.countdown && <ToastCountdownBar durationMs={toastDurationMs(toast)} />}
      <span style={{ fontSize: '13px', color: redesignText.strong, overflow: 'hidden', textOverflow: 'ellipsis' }}>
        <ToastMessageText message={toast.message} />
      </span>
      {(toast.actions ?? []).map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={() => {
            action.action()
            onRemove(toast.id)
          }}
          style={{
            height: phone ? SCENE_TOUCH_TARGET_PX : 30,
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '0 9px',
            border: 'none',
            borderRadius: redesignRadius.control,
            background: 'transparent',
            color: redesignAccent.text,
            fontFamily: 'inherit',
            fontSize: '13px',
            fontWeight: 500,
            cursor: 'pointer',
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
      {(toast.actions ?? []).length === 0 && (
        <button
          type="button"
          aria-label="Fermer"
          onClick={() => onRemove(toast.id)}
          style={{
            border: 'none',
            background: 'transparent',
            color: redesignText.muted,
            cursor: 'pointer',
            fontSize: '16px',
            lineHeight: 1,
            padding: '0 9px',
          }}
        >
          ×
        </button>
      )}
    </div>
  )
}

function SceneToast({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  useToastExpiry(toast, onRemove)
  return toast.mono ? <MonoAnnouncement toast={toast} /> : <MessageToast toast={toast} onRemove={onRemove} />
}

export function SceneToastRegion() {
  const [toasts, setToasts] = useState<Toast[]>([])

  useEffect(() => {
    const unregister = toastManager.registerSceneRegion()
    const unsubscribe = toastManager.subscribe((all) => setToasts(all.filter((toast) => toast.placement === 'scene')))
    return () => {
      unsubscribe()
      unregister()
    }
  }, [])

  const remove = useCallback((id: string) => toastManager.remove(id), [])

  return (
    <div
      data-testid="scene-toast-region"
      style={{
        position: 'absolute',
        left: 14,
        right: 14,
        bottom: 14,
        zIndex: layer.sceneNotice,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 9,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((toast) => (
        <SceneToast key={toast.id} toast={toast} onRemove={remove} />
      ))}
    </div>
  )
}
