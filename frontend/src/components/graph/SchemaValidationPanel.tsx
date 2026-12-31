/**
 * Panneau de validation conformité schéma JSON Unity (FR48 / Story 4.13, FR51).
 */
import { useState } from 'react'
import { theme } from '../../theme'
import { RetryNotice } from '../shared/RetryNotice'
import { GraphToolFloatingShell } from './GraphToolFloatingShell'
import { SchemaValidationIssueList } from './SchemaValidationIssueList'
import { UnitySchemaReferencePanel } from './UnitySchemaReferencePanel'
import type { SchemaPanelFailure } from '../../hooks/useSchemaValidationPanel'
import type { SchemaValidationIssue } from '../../types/graph'
import { useHeldFailure } from '../../hooks/useHeldFailure'

interface SchemaValidationPanelProps {
  isOpen: boolean
  isLoading: boolean
  isValid: boolean
  issues: SchemaValidationIssue[]
  warnings?: SchemaValidationIssue[]
  failure: SchemaPanelFailure | null
  onClose: () => void
  onReveal?: (issue: SchemaValidationIssue) => void
  whereOf?: (issue: SchemaValidationIssue) => string | null
}

const SCHEMA_STATUS_STYLES = {
  valid: {
    badge: { backgroundColor: theme.state.success.background, color: theme.state.success.color },
    label: 'La scène peut être exportée vers Unity.',
  },
  invalid: {
    badge: { backgroundColor: theme.state.error.background, color: theme.state.error.color },
  },
} as const

export function SchemaValidationPanel({
  isOpen,
  isLoading,
  isValid,
  issues,
  warnings = [],
  failure,
  onClose,
  onReveal,
  whereOf,
}: SchemaValidationPanelProps) {
  const [showSchemaReference, setShowSchemaReference] = useState(false)
  const shownFailure = useHeldFailure(failure, isLoading, isOpen)

  if (!isOpen) return null

  const errorCount = issues.length
  const errorSummary =
    errorCount === 1
      ? "1 erreur d'export"
      : `${errorCount} erreurs d'export`

  return (
    <>
      <GraphToolFloatingShell
        title={<strong>Vérifier l&apos;export Unity</strong>}
        onClose={onClose}
        dataTestId="schema-validation-panel"
        storageKey="schema-unity"
        // Sous la barre de vue et le bandeau « Export réussi », dont il couvrirait « Télécharger à nouveau ».
        initialOffset={{ top: 252, left: 320 }}
        width="min(400px, calc(100vw - 24px))"
        maxHeight="clamp(240px, calc(100vh - 264px), 540px)"
        closeButtonTestId="schema-close-btn"
        closeAriaLabel="Fermer"
        closeButtonChildren="✕"
        closeButtonStyle={{
          background: 'transparent',
          border: 'none',
          color: theme.text.secondary,
          fontSize: '1rem',
          padding: '0 4px',
        }}
      >
        {isLoading && !shownFailure && (
          <div
            data-testid="schema-loading-indicator"
            style={{ textAlign: 'center', padding: '1rem 0', color: theme.text.secondary }}
          >
            Vérification…
          </div>
        )}

        {shownFailure && (
          <RetryNotice
            testId="schema-failure"
            message={shownFailure.message}
            onRetry={shownFailure.onRetry}
            busy={isLoading}
          />
        )}

        {!isLoading && !failure && (
          <>
            <div
              data-testid="schema-status-badge"
              data-valid={String(isValid)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderRadius: 4,
                padding: '2px 8px',
                fontSize: '0.82rem',
                fontWeight: 600,
                marginBottom: 8,
                ...(isValid ? SCHEMA_STATUS_STYLES.valid.badge : SCHEMA_STATUS_STYLES.invalid.badge),
              }}
            >
              {isValid
                ? '✓ conforme'
                : `✗ ${errorCount} erreur${errorCount > 1 ? 's' : ''}`}
            </div>

            {isValid && warnings.length === 0 && (
              <p
                data-testid="schema-valid-label"
                style={{ margin: 0, fontSize: '0.82rem', color: theme.text.secondary }}
              >
                {SCHEMA_STATUS_STYLES.valid.label}
              </p>
            )}

            {!isValid && (
              <SchemaValidationIssueList
                title={errorSummary}
                issues={issues}
                variant="error"
                onReveal={onReveal}
                whereOf={whereOf}
                testIdPrefix="schema-error"
              />
            )}

            {warnings.length > 0 && (
              <SchemaValidationIssueList
                title="Avertissements"
                issues={warnings}
                variant="warning"
                onReveal={onReveal}
                whereOf={whereOf}
                testIdPrefix="schema-warning"
              />
            )}

            <button
              type="button"
              data-testid="schema-reference-link"
              onClick={() => setShowSchemaReference(true)}
              style={{
                marginTop: 12,
                background: 'transparent',
                border: `1px solid ${theme.border.primary}`,
                borderRadius: 4,
                padding: '4px 8px',
                fontSize: '0.78rem',
                color: theme.text.primary,
                cursor: 'pointer',
              }}
            >
              Schéma Unity de référence
            </button>
          </>
        )}
      </GraphToolFloatingShell>

      <UnitySchemaReferencePanel
        isOpen={showSchemaReference}
        onClose={() => setShowSchemaReference(false)}
      />
    </>
  )
}
