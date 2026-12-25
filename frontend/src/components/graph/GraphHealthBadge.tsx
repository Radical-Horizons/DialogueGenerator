/**
 * Badge santé de la barre du graphe : validité, erreurs ou avertissements ; un clic ouvre le détail.
 */
import { useGraphStore } from '../../store/graphStore'
import { theme } from '../../theme'
import { redesignFont } from '../../theme/redesignTokens'
import {
  formatGraphWarningBadgeLabel,
  summarizeGraphValidationWarnings,
} from '../../utils/graphValidationSummary'
import { selectGraphStructure } from '../../utils/graphStructure'

interface GraphHealthBadgeProps {
  showValidationPanel: boolean
  setShowValidationPanel: React.Dispatch<React.SetStateAction<boolean>>
}

export function GraphHealthBadge({ showValidationPanel, setShowValidationPanel }: GraphHealthBadgeProps) {
  const { nodes, edges } = useGraphStore(selectGraphStructure)
  const graphValidationErrors = useGraphStore((s) => s.validationErrors)
  const intentionalCycles = useGraphStore((s) => s.intentionalCycles)
  const errors = graphValidationErrors.filter((e) => e.severity === 'error')
  const warningSummary = summarizeGraphValidationWarnings(
    nodes,
    edges,
    graphValidationErrors,
    intentionalCycles
  )
  const hasErrors = errors.length > 0
  const isValid = !hasErrors && warningSummary.visibleWarnings.length === 0
  const title = isValid
    ? 'Graphe valide (validation automatique à chaque sauvegarde)'
    : showValidationPanel
      ? 'Cliquer pour masquer les détails'
      : 'Cliquer pour afficher les détails'
  const label = isValid
    ? 'Graphe valide'
    : hasErrors
      ? `${errors.length} erreur${errors.length > 1 ? 's' : ''}`
      : formatGraphWarningBadgeLabel(warningSummary)

  // Refonte UI : point + libellé mono, plus de pastille à fond coloré.
  const dotColor = isValid
    ? theme.state.accepted.border
    : hasErrors
      ? theme.state.error.color
      : theme.state.pending.border

  // Cliquable ⇒ vrai bouton : le point + libellé mono ne doit pas coûter l'accès clavier.
  const Tag = (isValid ? 'span' : 'button') as 'button' | 'span'

  return (
    <Tag
      {...(isValid ? {} : { type: 'button' as const })}
      data-testid="graph-health-badge"
      title={title}
      onClick={isValid ? undefined : () => setShowValidationPanel((v) => !v)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        border: 'none',
        background: 'none',
        padding: 0,
        margin: 0,
        cursor: isValid ? 'default' : 'pointer',
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        textTransform: 'uppercase',
        color: theme.text.secondary,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      {label}
    </Tag>
  )
}
