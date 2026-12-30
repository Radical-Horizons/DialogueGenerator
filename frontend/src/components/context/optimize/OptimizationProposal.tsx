import { theme } from '../../../theme'
import { remSize } from '../../../theme/uiTypography'
import type { OptimizeContextResponse } from '../../../types/api'
import { ENTITY_LABELS, primaryButton, secondaryButton } from './optimizeStyles'

const MAX_LISTED_CHANGES = 50

/** Ce que l'optimisation changerait, à accepter ou à refuser. */
export function OptimizationProposal({
  proposal,
  maxTokens,
  stale,
  onAccept,
  onRefuse,
}: {
  proposal: OptimizeContextResponse
  maxTokens: number
  /** Le dernier calcul a échoué : cette proposition est celle des règles d'avant. */
  stale: boolean
  onAccept: () => void
  onRefuse: () => void
}) {
  const overBudget = !proposal.no_op && !proposal.budget_respected
  const blocked = stale || overBudget
  const { changes_by_entity_type: reduced, pinned_entity_keys: pinned } = proposal.effect_report
  return (
    <div>
      {proposal.warnings.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          style={{
            marginBottom: '0.5rem',
            padding: '0.35rem',
            borderRadius: 4,
            backgroundColor: theme.state.warning.background,
            color: theme.state.warning.color,
            fontSize: remSize('small'),
          }}
        >
          {proposal.warnings.map((w, i) => (
            <div key={`w-${i}`}>{w}</div>
          ))}
        </div>
      )}
      <p style={{ fontSize: remSize('body'), margin: '0 0 0.5rem' }}>
        Tokens envoyés : {proposal.selection_tokens_before.toLocaleString()} →{' '}
        {proposal.selection_tokens_after.toLocaleString()} (plafond :{' '}
        {maxTokens.toLocaleString()})
      </p>
      {overBudget && (
        <p role="alert" style={{ fontSize: remSize('body'), color: theme.state.error.color, margin: '0 0 0.5rem' }}>
          Plafond toujours dépassé : retirer une épingle, augmenter le budget ou retirer des fiches.
        </p>
      )}
      <p style={{ fontSize: remSize('body'), margin: '0 0 0.5rem' }}>
        Tokens gardés : {proposal.pre_generation_context_fidelity_proxy_percent} %
      </p>
      <div style={{ fontSize: remSize('small'), margin: '0 0 0.75rem' }}>
        <strong>Changements</strong>
        <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem' }}>
          {Object.entries(reduced).map(([type, count]) => (
            <li key={type}>
              {ENTITY_LABELS[type] ?? type} : {count} {count > 1 ? 'fiches passées' : 'fiche passée'} en extrait
            </li>
          ))}
          {pinned.length > 0 && <li>Épinglées : {pinned.join(', ')}</li>}
        </ul>
      </div>
      {proposal.no_op ? (
        <p style={{ fontSize: remSize('body') }}>Aucun changement nécessaire (déjà sous le budget).</p>
      ) : (
        <>
          <p style={{ fontSize: remSize('body'), margin: '0 0 0.25rem' }}>
            {proposal.changes.length} {proposal.changes.length > 1 ? 'fiches' : 'fiche'} de COMPLET à EXTRAIT
          </p>
          <ul style={{ fontSize: remSize('small'), maxHeight: 140, overflowY: 'auto', margin: '0 0 0.75rem' }}>
            {proposal.changes.slice(0, MAX_LISTED_CHANGES).map((c, i) => (
              <li key={`${c.entity_type}-${c.entity_name}-${i}`}>
                {ENTITY_LABELS[c.entity_type] ?? c.entity_type} — {c.entity_name}
              </li>
            ))}
          </ul>
        </>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          onClick={onAccept}
          disabled={blocked}
          className="dg-btn-primary"
          style={primaryButton}
        >
          Accepter
        </button>
        <button type="button" onClick={onRefuse} style={secondaryButton}>
          Refuser
        </button>
      </div>
    </div>
  )
}
