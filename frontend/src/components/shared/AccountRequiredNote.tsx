/**
 * Dit pourquoi un bouton d'écriture est grisé pour un invité. L'`id` sert d'`aria-describedby`
 * au bouton : un contrôle désactivé ne reçoit ni focus ni infobulle fiable.
 */
import type { ReactNode } from 'react'
import { redesignText } from '../../theme/redesignTokens'

export function AccountRequiredNote({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      role="note"
      data-testid={id}
      style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.45, color: redesignText.secondary }}
    >
      {children}
    </p>
  )
}
