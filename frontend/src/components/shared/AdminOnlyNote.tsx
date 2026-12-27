/** À la place d'un réglage commun que seul l'administrateur change : l'écran dit pourquoi il ne s'édite pas. */
import type { ReactNode } from 'react'
import { redesignText } from '../../theme/redesignTokens'

export function AdminOnlyNote({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignText.muted }}>{children}</p>
}
