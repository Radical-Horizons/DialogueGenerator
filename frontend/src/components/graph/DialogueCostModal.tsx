/**
 * Modal de breakdown des coûts LLM pour un dialogue.
 * Extrait de GraphEditor pour isoler ce bloc JSX auto-suffisant.
 */
import { DialogueCostBreakdown } from '../usage/DialogueCostBreakdown'
import { usageDialogueId } from '../../utils/usageDialogueId'
import { theme } from '../../theme'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import { modalTypography } from '../../theme/responsiveChrome'
import { GRAPH_TOOL_FLOATING_PANEL_Z_INDEX } from './graphToolbarConstants'
import { redesignShadow } from '../../theme/redesignTokens'

interface DialogueCostModalProps {
  filename: string
  /** `inspector` : rendu nu dans l'inspecteur de graphe (écran 2e), sans chrome flottant. */
  variant?: 'floating' | 'inspector'
  onClose?: () => void
}

export function DialogueCostModal({ filename, variant = 'floating', onClose }: DialogueCostModalProps) {
  const { ref: panelRef, isNarrow } = useNarrowInlineSize(520)
  const typo = isNarrow ? modalTypography.narrow : modalTypography.comfortable

  // Variante inspecteur (écran 2e) : le breakdown seul, sans fond ni cadre de modale.
  if (variant === 'inspector') {
    return (
      <div data-testid="dialogue-cost-inspector" style={{ padding: '0 18px 12px' }}>
        <DialogueCostBreakdown dialogueId={usageDialogueId(filename)} />
      </div>
    )
  }

  return (
    <div
      role="dialog"
      aria-label="Breakdown des coûts du dialogue"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: GRAPH_TOOL_FLOATING_PANEL_Z_INDEX + 500,
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '440px',
          maxHeight: '85vh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: theme.background.elevated,
          border: `1px solid ${theme.border.primary}`,
          borderRadius: '10px',
          boxShadow: `0 12px 40px ${redesignShadow.a40}`,
        }}
        onClick={(e) => e.stopPropagation()}
        ref={panelRef}
      >
        <div
          style={{
            flex: '0 0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: isNarrow ? '0.65rem 0.8rem' : '0.75rem 1rem',
            borderBottom: `1px solid ${theme.border.primary}`,
          }}
        >
          <span style={{ fontSize: `${typo.titleFontRem}rem`, fontWeight: 600, color: theme.text.primary }}>
            Coûts du dialogue
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.25rem 0.5rem',
              fontSize: `${typo.titleFontRem}rem`,
              lineHeight: 1,
              background: 'transparent',
              color: theme.text.secondary,
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
            }}
            aria-label="Fermer"
            title="Fermer"
          >
            ×
          </button>
        </div>
        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: isNarrow ? '0.8rem' : '1rem' }}>
          <DialogueCostBreakdown dialogueId={usageDialogueId(filename)} />
        </div>
        <div
          style={{
            flex: '0 0 auto',
            display: 'flex',
            justifyContent: 'flex-end',
            padding: isNarrow ? '0.5rem 0.8rem 0.8rem' : '0.5rem 1rem 1rem',
            borderTop: `1px solid ${theme.border.primary}`,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.4rem 0.9rem',
              fontSize: `${typo.bodyFontRem}rem`,
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              cursor: 'pointer',
            }}
            aria-label="Fermer le panneau des coûts"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
