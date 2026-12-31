/** Repli fermé des détails techniques de la synchro : chemins, fichiers, reprises. */
import type { ReactNode } from 'react'
import { theme } from '../../theme'

export function GddNotionSyncDetails({ children }: { children: ReactNode }) {
  return (
    <details style={{ margin: '0 0 0.75rem 0', color: theme.text.secondary, fontSize: '0.8rem', lineHeight: 1.45 }}>
      <summary style={{ cursor: 'pointer' }}>Détails techniques</summary>
      <div style={{ marginTop: '0.35rem', overflowWrap: 'anywhere' }}>{children}</div>
    </details>
  )
}
