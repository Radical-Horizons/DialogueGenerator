/**
 * Bloc d'une section des Réglages : titre mono sous un filet, contenu en dessous (pas de grille
 * 240 px + contenu, qui serrerait le sélecteur de champs).
 */
import type { ReactNode } from 'react'
import { redesignText } from '../../theme/redesignTokens'
import { settingsHairline, settingsMonoLabel } from './settingsStyles'

export function SettingsBlock({
  id,
  title,
  hint,
  children,
}: {
  id: string
  title: string
  hint?: ReactNode
  children: ReactNode
}) {
  const labelId = `settings-block-${id}`
  return (
    <section
      aria-labelledby={labelId}
      data-testid={labelId}
      style={{ padding: '14px 0 20px', borderTop: settingsHairline, display: 'flex', flexDirection: 'column', gap: 9 }}
    >
      <h2 id={labelId} style={{ ...settingsMonoLabel, margin: 0, fontWeight: 400 }}>
        {title}
      </h2>
      {hint && (
        <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary, maxWidth: 640 }}>
          {hint}
        </p>
      )}
      <div style={{ minWidth: 0 }}>{children}</div>
    </section>
  )
}
