/** Alerte de sauvegarde, la même sur Réglages › Sauvegardes et sur l'Accueil des scènes. */
import type { CSSProperties, ReactNode } from 'react'
import { redesignState, redesignText } from '../../theme/redesignTokens'
import type { BackupAlert } from './backupsModel'

export function BackupAlertBlock({
  alert,
  style,
  children,
}: {
  alert: BackupAlert
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 3,
        padding: '9px 14px',
        background: redesignState.pendingBg,
        boxShadow: `inset 2px 0 0 ${redesignState.pending}`,
        ...style,
      }}
    >
      <span style={{ fontSize: '13.5px', fontWeight: 500, color: redesignText.strong }}>
        <span aria-hidden="true" style={{ color: redesignState.pending }}>
          ▲
        </span>{' '}
        {alert.title}
      </span>
      <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.body }}>{alert.text}</span>
      {children}
    </div>
  )
}
