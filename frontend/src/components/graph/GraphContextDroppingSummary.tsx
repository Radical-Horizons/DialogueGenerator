/**
 * Résumé agrégé pour le panneau « Fiches non utilisées » (FR44).
 */
import { theme } from '../../theme'
import type { DetectContextDroppingResponse } from '../../types/graph'
import { PROFILE_LABEL } from './contextDroppingLabels'

export function GraphContextDroppingSummary({
  response,
}: {
  response: DetectContextDroppingResponse
}) {
  return (
    <div data-testid="graph-context-dropping-summary" style={{ marginBottom: '0.5rem' }}>
      {response.message ? (
        <p style={{ fontSize: '0.8rem', color: theme.text.secondary }}>{response.message}</p>
      ) : null}
      <p style={{ fontWeight: 600 }}>{response.summary}</p>
      <p style={{ fontSize: '0.75rem', color: theme.text.secondary }}>
        Profil : {PROFILE_LABEL[response.rules_profile_effective] ?? response.rules_profile_effective}
      </p>
      <p style={{ fontSize: '0.72rem', color: theme.text.tertiary, marginTop: '0.35rem' }}>
        Un nom de plusieurs mots compte comme utilisé dès qu&apos;un de ses mots importants figure dans une
        réplique ou une réponse. Les synonymes et les titres ne comptent pas.
      </p>
    </div>
  )
}
