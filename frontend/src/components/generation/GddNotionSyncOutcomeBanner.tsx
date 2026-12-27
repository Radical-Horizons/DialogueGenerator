/** Bandeau de fin de synchro : succès, action requise ou échec. */
import { useEffect, useRef } from 'react'
import type { GddNotionSyncOutcomeTone } from '../../hooks/useGddNotionSyncUi'
import { theme } from '../../theme'
import { redesignText } from '../../theme/redesignTokens'
import { scrollBehavior } from '../../utils/appearance'

function gddSyncOutcomeBannerPalette(tone: GddNotionSyncOutcomeTone): {
  border: string
  background: string
  accent: string
  title: string
} {
  if (tone === 'error') {
    return {
      border: theme.state.error.border,
      background: theme.state.error.background,
      accent: theme.state.error.color,
      title: 'Synchronisation échouée',
    }
  }
  if (tone === 'warning') {
    return {
      border: theme.state.warning.border,
      background: theme.state.warning.background,
      accent: theme.state.warning.color,
      title: 'Synchronisation terminée — action requise',
    }
  }
  return {
    border: theme.state.success.color,
    background: theme.state.success.background,
    accent: theme.state.success.color,
    title: 'Synchronisation réussie',
  }
}

export function GddNotionSyncOutcomeBanner({
  tone,
  message,
  onClose,
}: {
  tone: GddNotionSyncOutcomeTone
  message: string
  onClose: () => void
}) {
  // Les boutons de sync sont loin sous le bandeau : sans défilement, il s'affiche hors de l'écran.
  const outcomeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    outcomeRef.current?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() })
  }, [tone, message])

  const pal = gddSyncOutcomeBannerPalette(tone)
  return (
    <div
      ref={outcomeRef}
      role="status"
      aria-live="polite"
      style={{
        margin: '0 0 1rem 0',
        padding: '1rem 1rem 0.9rem',
        borderRadius: '8px',
        border: `2px solid ${pal.border}`,
        backgroundColor: pal.background,
        boxShadow: theme.shadow.card,
      }}
    >
      <div
        style={{
          color: theme.text.primary,
          fontWeight: 700,
          fontSize: '1rem',
          marginBottom: '0.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
        }}
      >
        <span aria-hidden style={{ color: pal.accent, fontSize: '1.15rem' }}>
          {tone === 'error' ? '✕' : tone === 'warning' ? '!' : '✓'}
        </span>
        {pal.title}
      </div>
      <p
        style={{
          margin: '0 0 1rem 0',
          color: theme.text.primary,
          fontSize: '0.92rem',
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {message}
      </p>
      <button
        type="button"
        onClick={onClose}
        style={{
          padding: '0.55rem 1.25rem',
          borderRadius: '6px',
          border: `1px solid ${theme.button.default.border}`,
          backgroundColor: 'transparent',
          color: redesignText.body,
          cursor: 'pointer',
          fontWeight: 500,
          fontSize: '0.9rem',
        }}
      >
        Fermer ce message
      </button>
    </div>
  )
}
