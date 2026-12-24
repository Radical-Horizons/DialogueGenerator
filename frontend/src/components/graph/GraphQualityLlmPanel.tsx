/**
 * Panneau « Qualité LLM » : évaluation juge + rapport + historique session (FR42).
 * L'évaluation est un appel payant : fermée à l'invité, qui lit pourquoi.
 */
import { useCallback, useState } from 'react'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import { theme } from '../../theme'
import * as graphAPI from '../../api/graph'
import { getErrorMessage } from '../../types/errors'
import type { EvaluateDialogueQualityResponse } from '../../types/graph'
import {
  SCORE_VARIANCE_SESSION_REMINDER,
  mergeHighScoreStrengths,
  mergeLowScoreSuggestions,
  qualityBandForOverallScore,
} from '../../utils/qualityLlmUi'
import { GraphQualityLlmHistorySparkline } from './GraphQualityLlmHistorySparkline'
import { GraphQualityLlmCriteriaList } from './GraphQualityLlmCriteriaList'
import { GraphToolFloatingShell } from './GraphToolFloatingShell'
import { AccountRequiredNote } from '../shared/AccountRequiredNote'
import { toGraphNodePayloads, toGraphEdgePayloads } from '../../utils/graphPayload'

export const QUALITY_GUEST_TEXT =
  'Évaluer la qualité demande un compte : chaque évaluation est un appel au modèle, compté dans le budget.'
const GUEST_NOTE_ID = 'graph-quality-llm-guest'

interface GraphQualityLlmPanelProps {
  /** `inspector` : rendu nu dans l'inspecteur de graphe (écran 2e), sans chrome flottant. */
  variant?: 'floating' | 'inspector'
  onClose?: () => void
}

interface HistoryEntry {
  at: number
  score: number
}

/**
 * Overlay graphe : lance l’évaluation, affiche le rapport et l’historique session.
 */
export function GraphQualityLlmPanel({ variant = 'floating', onClose }: GraphQualityLlmPanelProps) {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const isGuest = useAuthStore(selectIsGuest)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [last, setLast] = useState<EvaluateDialogueQualityResponse | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])

  const runEvaluate = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await graphAPI.evaluateDialogueQuality({
        nodes: toGraphNodePayloads(nodes),
        edges: toGraphEdgePayloads(edges),
      })
      setLast(res)
      setHistory((h) => [...h, { at: Date.now(), score: res.overall_score }])
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [nodes, edges])

  const evaluateDisabled = isGuest || loading || nodes.length === 0

  const band = last ? qualityBandForOverallScore(last.overall_score) : null
  const lowSuggestions =
    last && band === 'low'
      ? mergeLowScoreSuggestions(last.suggestions, last.criteria)
      : []
  const highStrengths =
    last && band === 'high'
      ? mergeHighScoreStrengths(last.strengths, last.criteria)
      : []

  return (
    <GraphToolFloatingShell
      variant={variant}
      title={<strong>Qualité LLM</strong>}
      onClose={onClose}
      dataTestId="graph-quality-llm-panel"
      storageKey="quality-llm"
      initialOffset={{ top: 56, left: 24 }}
      width="min(420px, calc(100vw - 24px))"
      maxHeight="min(72vh, 580px)"
      closeButtonTestId="graph-quality-llm-close"
    >
      <p style={{ margin: '0 0 0.5rem', color: theme.text.secondary, fontSize: '0.8rem' }}>
        {SCORE_VARIANCE_SESSION_REMINDER}
      </p>
      <button
        type="button"
        data-testid="graph-quality-llm-evaluate"
        disabled={evaluateDisabled}
        aria-describedby={isGuest ? GUEST_NOTE_ID : undefined}
        onClick={() => void runEvaluate()}
        style={{
          padding: '0.5rem 1rem',
          borderRadius: 6,
          border: `1px solid ${theme.border.primary}`,
          backgroundColor: evaluateDisabled
            ? theme.state.hover.background
            : theme.button.primary.background,
          color: evaluateDisabled ? theme.text.secondary : theme.button.primary.color,
          cursor: evaluateDisabled ? 'not-allowed' : 'pointer',
          marginBottom: '0.75rem',
        }}
      >
        {loading ? 'Évaluation…' : 'Évaluer la qualité'}
      </button>
      {isGuest ? <AccountRequiredNote id={GUEST_NOTE_ID}>{QUALITY_GUEST_TEXT}</AccountRequiredNote> : null}
      {error ? (
        <div
          role="alert"
          data-testid="graph-quality-llm-error"
          style={{
            padding: '0.5rem',
            borderRadius: 6,
            backgroundColor: theme.state.error.background,
            color: theme.state.error.color,
            marginBottom: '0.75rem',
          }}
        >
          {error}
        </div>
      ) : null}
      {history.length > 0 ? (
        <div style={{ marginBottom: '0.75rem' }}>
          <div style={{ fontSize: '0.8rem', color: theme.text.secondary, marginBottom: 4 }}>
            Historique session ({history.length})
          </div>
          <div style={{ color: theme.text.primary }}>
            <GraphQualityLlmHistorySparkline history={history} />
          </div>
        </div>
      ) : null}
      {last ? (
        <div data-testid="graph-quality-llm-report">
          <div style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 4 }}>
            Score global : {last.overall_score} / 10
          </div>
          <p style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: theme.text.secondary }}>
            Marge documentée ±{last.score_variance_margin} — {last.score_variance_note}
          </p>
          {band === 'low' ? (
            <div
              data-testid="graph-quality-llm-warning-low"
              style={{
                padding: '0.5rem',
                borderRadius: 6,
                backgroundColor: theme.state.warning.background,
                color: theme.state.warning.color,
                marginBottom: '0.5rem',
              }}
            >
              Qualité faible — considérer une régénération.
              {lowSuggestions.length > 0 ? (
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {lowSuggestions.map((s, i) => (
                    <li key={`s-${i}-${s.slice(0, 24)}`}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {band === 'high' ? (
            <div
              data-testid="graph-quality-llm-positive-high"
              style={{
                padding: '0.5rem',
                borderRadius: 6,
                backgroundColor: theme.state.success.background,
                color: theme.state.success.color,
                marginBottom: '0.5rem',
              }}
            >
              Qualité excellente.
              {highStrengths.length > 0 ? (
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {highStrengths.map((s, i) => (
                    <li key={`t-${i}-${s.slice(0, 24)}`}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {last.global_comment ? (
            <p style={{ margin: '0 0 0.75rem' }}>{last.global_comment}</p>
          ) : null}
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Critères</div>
          <GraphQualityLlmCriteriaList criteria={last.criteria} />
          <p style={{ margin: '0.75rem 0 0', fontSize: '0.75rem', color: theme.text.secondary }}>
            Modèle : {last.model_id} ({last.provider})
          </p>
        </div>
      ) : null}
    </GraphToolFloatingShell>
  )
}
