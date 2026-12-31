/**
 * Ce que seule la validation du graphe trouve (cycle, titre, test, lore, flag), nommé ; un clic ouvre
 * le détail. Répliques vides, suites introuvables et répliques jamais atteintes se comptent dans la
 * barre d'état : ici, elles y contrediraient son compte. Rien à dire : rien d'affiché.
 */
import { useMemo } from 'react'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../store/graphStore'
import { redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import type { ValidationErrorDetail } from '../../types/graph'

const IN_STATUS_BAR = new Set([
  'broken_reference',
  'missing_dialogue_text',
  'orphan_node',
  'unreachable_node',
  'dead_end_node',
])
/** Une réplique sans suite est une fin, pas un problème. */
const NOT_A_PROBLEM = new Set(['cul_de_sac_node'])

const NAMES: ReadonlyArray<{ prefix: string; one: string; many: string }> = [
  { prefix: 'cycle_detected', one: 'cycle', many: 'cycles' },
  { prefix: 'missing_display_name', one: 'réplique sans titre', many: 'répliques sans titre' },
  { prefix: 'missing_stable_id', one: 'identifiant à réparer', many: 'identifiants à réparer' },
  { prefix: 'missing_test', one: 'test incomplet', many: 'tests incomplets' },
  { prefix: 'lore_', one: 'point de lore', many: 'points de lore' },
  { prefix: 'dialogue_flag_', one: 'flag à vérifier', many: 'flags à vérifier' },
]
const MIXED = { one: 'point à vérifier', many: 'points à vérifier' }

const nameOf = ({ type }: ValidationErrorDetail) => NAMES.find(({ prefix }) => type.startsWith(prefix)) ?? MIXED

function ownIssues(issues: ValidationErrorDetail[], intentionalCycles: string[]): ValidationErrorDetail[] {
  return issues.filter(
    ({ type, cycle_id }) =>
      !IN_STATUS_BAR.has(type) && !NOT_A_PROBLEM.has(type) && !(cycle_id && intentionalCycles.includes(cycle_id)),
  )
}

interface GraphHealthBadgeProps {
  /** Barre étroite : le point et le nombre ; le nom entier se lit au survol et au lecteur d'écran. */
  short?: boolean
  showValidationPanel: boolean
  setShowValidationPanel: React.Dispatch<React.SetStateAction<boolean>>
}

export function GraphHealthBadge({ short = false, showValidationPanel, setShowValidationPanel }: GraphHealthBadgeProps) {
  const validationErrors = useGraphStore((s) => s.validationErrors)
  const intentionalCycles = useGraphStore((s) => s.intentionalCycles)
  const issues = useMemo(() => ownIssues(validationErrors, intentionalCycles), [validationErrors, intentionalCycles])
  const height = useSceneTargetHeight(28)
  if (issues.length === 0) return null

  const names = new Set(issues.map(nameOf))
  const name = names.size === 1 ? [...names][0] : MIXED
  const label = `${issues.length} ${issues.length > 1 ? name.many : name.one}`
  const hasErrors = issues.some(({ severity }) => severity === 'error')

  return (
    <button
      type="button"
      data-testid="graph-health-badge"
      title={`${label} (${showValidationPanel ? 'masquer' : 'afficher'} les détails)`}
      aria-label={short ? label : undefined}
      aria-expanded={showValidationPanel}
      onClick={() => setShowValidationPanel((v) => !v)}
      style={{
        height,
        minWidth: height,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        flex: 'none',
        border: 'none',
        background: 'none',
        padding: 0,
        cursor: 'pointer',
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        textTransform: 'uppercase',
        color: redesignText.secondary,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: hasErrors ? redesignState.error : redesignState.pending,
          flexShrink: 0,
        }}
      />
      {short ? issues.length : label}
    </button>
  )
}
