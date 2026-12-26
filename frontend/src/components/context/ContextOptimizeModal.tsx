/**
 * Modal optimisation contexte GDD sous budget (FR21) : règles, proposition, puis bilan une fois appliquée.
 */
import { useId } from 'react'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import { modalTypography } from '../../theme/responsiveChrome'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { OptimizationProposal } from './optimize/OptimizationProposal'
import { OptimizationRules } from './optimize/OptimizationRules'
import { primaryButton, secondaryButton } from './optimize/optimizeStyles'
import { useContextOptimization, type ContextOptimizeSource } from './optimize/useContextOptimization'

export interface ContextOptimizeModalProps {
  onClose: () => void
  onApplied: () => void
  source: ContextOptimizeSource
}

export function ContextOptimizeModal({ onClose, onApplied, source }: ContextOptimizeModalProps) {
  const titleId = useId()
  const { ref: panelRef, isNarrow } = useNarrowInlineSize(520)
  const typo = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const { phase, error, proposal, accept, undo } = useContextOptimization(source)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: layer.top,
        backgroundColor: redesignBackdrop.a55,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          maxWidth: 520,
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: theme.background.primary,
          color: theme.text.primary,
          borderRadius: 8,
          border: `1px solid ${theme.border.primary}`,
          padding: isNarrow ? '0.85rem' : '1rem',
          boxShadow: `0 8px 32px ${redesignShadow.a35}`,
        }}
        ref={panelRef}
      >
        <h2 id={titleId} style={{ margin: '0 0 0.75rem', fontSize: `${typo.titleFontRem}rem` }}>
          Optimiser le contexte
        </h2>

        <OptimizationRules selections={source.selections} fontSize={`${typo.bodyFontRem}rem`} />

        {phase === 'loading' && <p style={{ fontSize: remSize('accent') }}>Calcul de la proposition…</p>}

        {error && (
          <p role="alert" style={{ color: theme.state.error.color, fontSize: remSize('accent') }}>
            {error}
          </p>
        )}

        {phase === 'preview' && proposal && (
          <OptimizationProposal
            proposal={proposal}
            maxTokens={source.maxTokens}
            stale={error !== null}
            onAccept={() => {
              accept()
              onApplied()
            }}
            onRefuse={onClose}
          />
        )}

        {phase === 'report' && proposal && (
          <div aria-live="polite">
            <p style={{ fontSize: remSize('accent'), margin: '0 0 0.5rem' }}>
              Optimisation appliquée. Tokens économisés :{' '}
              <strong>{proposal.tokens_saved.toLocaleString()}</strong> — entités passées en extrait :{' '}
              <strong>{proposal.changes.length}</strong>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" onClick={onClose} className="dg-btn-primary" style={primaryButton}>
                Fermer
              </button>
              <button
                type="button"
                onClick={() => {
                  undo()
                  onClose()
                }}
                style={secondaryButton}
              >
                Annuler (restaurer la sélection)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
