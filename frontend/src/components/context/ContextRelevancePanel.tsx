/**
 * Panneau Pertinence contexte GDD (Story 3.6) — part reprise, détail par type, historique de la scène.
 */
import { useEffect, useState } from 'react'
import axios from 'axios'
import * as llmUsageApi from '../../api/llmUsage'
import type { ContextRelevanceHistoryEntry, ContextRelevanceReport } from '../../api/llmUsage'
import { useGraphStore } from '../../store/graphStore'
import { getErrorMessage } from '../../types/errors'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import { redesignFont, redesignMonoLabelStyle } from '../../theme/redesignTokens'
import { FieldHelp } from '../help/FieldHelp'
import { formatContextScorePercent } from '../../utils/contextRelevanceFormat'
import { formatUsageDate, replyTitleOf } from '../../utils/contextUsageLabels'

const figure = { fontFamily: redesignFont.mono }

const TYPE_LABELS: Record<string, string> = {
  characters: 'Personnages',
  locations: 'Lieux',
  regions: 'Lieux',
  themes: 'Thèmes',
  items: 'Objets',
  species: 'Espèces',
  communities: 'Communautés',
  other: 'Autre',
}

function labelForType(key: string): string {
  return TYPE_LABELS[key] ?? key
}

function historyRowKey(row: ContextRelevanceHistoryEntry, index: number): string {
  return `${row.request_id}-${row.timestamp}-${row.node_id ?? 'unknown'}-${index}`
}

export function ContextRelevancePanel() {
  const dialogueId = useGraphStore((s) => s.documentId ?? s.dialogueMetadata.filename ?? null)
  const nodeId = useGraphStore((s) => s.selectedNodeId)
  const nodes = useGraphStore((s) => s.nodes)

  const [detail, setDetail] = useState<ContextRelevanceReport | null>(null)
  const [history, setHistory] = useState<ContextRelevanceHistoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailMissing, setDetailMissing] = useState(false)

  useEffect(() => {
    if (!dialogueId || !nodeId) {
      setDetail(null)
      setHistory([])
      setDetailMissing(false)
      setError(null)
      return
    }

    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      setDetailMissing(false)
      try {
        const [d, h] = await Promise.all([
          llmUsageApi.getNodeContextRelevance(dialogueId, nodeId),
          llmUsageApi.getContextRelevanceHistory(dialogueId),
        ])
        if (!cancelled) {
          const present = d.record_present !== false
          if (present) {
            setDetail(d)
            setDetailMissing(false)
          } else {
            setDetail(null)
            setDetailMissing(true)
          }
          setHistory(h.entries)
        }
      } catch (e) {
        if (cancelled) return
        if (axios.isAxiosError(e) && e.response?.status === 404) {
          setDetail(null)
          setDetailMissing(true)
          try {
            const h = await llmUsageApi.getContextRelevanceHistory(dialogueId)
            if (!cancelled) setHistory(h.entries)
          } catch {
            if (!cancelled) setHistory([])
          }
        } else {
          setError(getErrorMessage(e))
          setDetail(null)
          setHistory([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [dialogueId, nodeId])

  if (!dialogueId) {
    return (
      <div
        data-testid="context-relevance-panel"
        style={{
          padding: '0.6rem 0.75rem',
          fontSize: remSize('body'),
          color: theme.text.secondary,
        }}
      >
        Ouvrir une scène pour voir la pertinence du contexte.
      </div>
    )
  }

  if (!nodeId) {
    return (
      <div
        data-testid="context-relevance-panel"
        style={{
          padding: '0.6rem 0.75rem',
          fontSize: remSize('body'),
          color: theme.text.secondary,
        }}
      >
        Sélectionner une réplique pour voir la pertinence du contexte.
      </div>
    )
  }

  return (
    <div
      data-testid="context-relevance-panel"
      style={{
        padding: '0.6rem 0.75rem',
        flexShrink: 0,
        backgroundColor: theme.background.secondary,
      }}
    >
      <FieldHelp help="relevance" style={{ marginBottom: '0.35rem' }}>
        <span style={{ fontSize: remSize('accent'), fontWeight: 700, color: theme.text.primary }}>
          Pertinence du contexte
        </span>
      </FieldHelp>
      {loading && (
        <div style={{ fontSize: remSize('body'), color: theme.text.secondary }}>Chargement…</div>
      )}
      {error && (
        <div style={{ fontSize: remSize('body'), color: theme.state.error.color }}>{error}</div>
      )}
      {!loading && detailMissing && (
        <div style={{ fontSize: remSize('body'), color: theme.text.secondary }}>
          Aucune mesure : réplique sans génération enregistrée.
        </div>
      )}
      {!loading && detail && (
        <>
          <div
            data-testid="context-relevance-score"
            style={{ fontSize: remSize('section'), fontWeight: 600, color: theme.text.primary }}
          >
            Contexte repris : <span style={figure}>{formatContextScorePercent(detail.score_percent)}</span>
            {detail.low_context_warning && (
              <span
                data-testid="context-relevance-warning"
                style={{
                  marginLeft: '0.5rem',
                  fontSize: remSize('small'),
                  fontWeight: 600,
                  color: theme.state.warning.color,
                }}
              >
                Contexte peu repris (moins de <span style={figure}>{detail.low_threshold_percent} %</span>)
              </span>
            )}
          </div>
          {detail.low_context_warning && detail.suggestions_hints.length > 0 && (
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: remSize('small') }}>
              {detail.suggestions_hints.map((hint) => (
                <li key={hint}>{hint}</li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: '0.45rem', fontSize: remSize('small'), color: theme.text.secondary }}>
            Par type :
            {Object.entries(detail.breakdown_by_type).map(([k, v]) => (
              <span key={k} style={{ marginLeft: '0.5rem' }}>
                {labelForType(k)} <span style={figure}>{formatContextScorePercent(v)}</span>
              </span>
            ))}
          </div>
          {detail.reflected_types.length > 0 && (
            <div
              data-testid="context-relevance-reflected"
              style={{ marginTop: '0.35rem', fontSize: remSize('caption'), color: theme.text.secondary }}
            >
              <span style={{ fontWeight: 600, color: theme.text.primary }}>Bien repris : </span>
              {detail.reflected_types.map((k) => labelForType(k)).join(', ')}
            </div>
          )}
          {detail.weak_types.length > 0 && (
            <div
              data-testid="context-relevance-weak"
              style={{ marginTop: '0.2rem', fontSize: remSize('caption'), color: theme.text.secondary }}
            >
              <span style={{ fontWeight: 600, color: theme.text.primary }}>
                Peu ou pas repris :{' '}
              </span>
              {detail.weak_types.map((k) => labelForType(k)).join(', ')}
            </div>
          )}
        </>
      )}
      {history.length > 0 && (
        <details
          data-testid="context-relevance-history-details"
          style={{ marginTop: '0.55rem' }}
        >
          <summary
            style={{
              cursor: 'pointer',
              fontSize: remSize('small'),
              fontWeight: 600,
              color: theme.text.primary,
              listStyle: 'none',
            }}
          >
            Historique (<span style={figure}>{history.length}</span>)
          </summary>
          <ul
            data-testid="context-relevance-history"
            style={{
              margin: '0.25rem 0 0',
              paddingLeft: '1rem',
              maxHeight: '100px',
              overflowY: 'auto',
              fontSize: remSize('caption'),
              color: theme.text.secondary,
            }}
          >
            {history.map((row, index) => (
              <li key={historyRowKey(row, index)}>
                <span style={figure}>{formatUsageDate(row.timestamp)}</span> · {replyTitleOf(nodes, row.node_id)} ·{' '}
                <span style={figure}>{formatContextScorePercent(row.score_percent)}</span>
                {row.low_context_warning && (
                  <span
                    style={{
                      ...redesignMonoLabelStyle,
                      marginLeft: 5,
                      fontSize: '9.5px',
                      color: theme.state.warning.color,
                    }}
                  >
                    faible
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
