/**
 * Fenêtre d'aide des raccourcis de `/` (CTRL+/ ou « ? ») : la feuille générée de la table, cherchable
 * et groupée par contexte (story 20.14), la même que l'aide de la scène.
 */
import { useEffect } from 'react'
import { theme } from '../../theme'
import { ShortcutsSheet } from './ShortcutsSheet'
import {
  redesignBackdrop,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'

const KBD_STYLE: React.CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  color: redesignText.muted,
  padding: '2px 6px',
  border: `1px solid ${redesignHairline.strong}`,
  borderRadius: '4px',
  backgroundColor: 'transparent',
  whiteSpace: 'nowrap',
}

export interface KeyboardShortcutsHelpProps {
  isOpen: boolean
  onClose: () => void
}

export function KeyboardShortcutsHelp({ isOpen, onClose }: KeyboardShortcutsHelpProps) {
  // Fermer avec Escape
  useEffect(() => {
    if (!isOpen) return
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Raccourcis clavier"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: redesignBackdrop.a50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: theme.background.elevated,
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: `${redesignRadius.frame}px`,
          padding: `${redesignSpacing.lg}px`,
          maxWidth: '600px',
          width: '90%',
          maxHeight: '80vh',
          overflowY: 'auto',
          boxSizing: 'border-box',
          boxShadow: theme.shadow.card,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: `${redesignSpacing.md}px` }}>
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: redesignText.strong }}>Raccourcis clavier</h2>
          <button
            onClick={onClose}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = redesignHairline.rowHover
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
            }}
            style={{
              background: 'transparent',
              border: 'none',
              borderRadius: `${redesignRadius.control}px`,
              fontSize: '18px',
              lineHeight: 1,
              cursor: 'pointer',
              color: redesignText.muted,
              padding: `2px ${redesignSpacing.xs}px`,
            }}
            aria-label="Fermer"
          >
            ×
          </button>
        </div>

        <ShortcutsSheet autoFocus maxListHeight="calc(80vh - 160px)" />

        <div
          style={{
            marginTop: `${redesignSpacing.md}px`,
            fontSize: '12px',
            color: redesignText.secondary,
            textAlign: 'center',
          }}
        >
          Appuyez sur <kbd style={KBD_STYLE}>ÉCHAP</kbd> pour fermer
        </div>
      </div>
    </div>
  )
}

