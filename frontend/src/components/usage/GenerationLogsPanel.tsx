/**
 * Panneau "Logs de génération" pour un dialogue (Story 1.15).
 * Liste chronologique (plus récent en premier), détail au clic (prompt, réponse, coût),
 * filtres période et provider, résumé « X générations, Y € total ».
 */
import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getGenerationLogs,
  type GenerationLogEntry,
  type GetGenerationLogsParams,
} from '../../api/llmUsage'
import { formatCostDetail, formatDurationMs, formatNumber } from '../../utils/formatCurrency'
import './GenerationLogsPanel.css'
import { RetryNotice } from '../shared/RetryNotice'
import { StyledSelect } from '../shared/StyledSelect'
import { useQueryFailure } from '../../hooks/useHeldFailure'

import {
  csvEscape,
  downloadLogBlob,
  formatLogTimestamp,
  getPeriodRange,
  type PeriodFilter,
} from '../../utils/logPanelUtils'

type ProviderFilter = 'all' | 'openai' | 'mistral'

function filterByProvider(entries: GenerationLogEntry[], provider: ProviderFilter): GenerationLogEntry[] {
  if (provider === 'all') return entries
  const lower = (s: string) => s.toLowerCase()
  return entries.filter((e) => {
    const m = lower(e.model_name)
    if (provider === 'openai') return m.includes('gpt') || m.includes('openai')
    if (provider === 'mistral') return m.includes('mistral')
    return true
  })
}

export interface GenerationLogsPanelProps {
  /** ID du dialogue (nom fichier Unity). */
  dialogueId: string
}

export function GenerationLogsPanel({ dialogueId }: GenerationLogsPanelProps) {
  const [period, setPeriod] = useState<PeriodFilter>('week')
  const [provider, setProvider] = useState<ProviderFilter>('all')
  const [selectedEntry, setSelectedEntry] = useState<GenerationLogEntry | null>(null)

  const params: GetGenerationLogsParams = useMemo(() => {
    const { start_date, end_date } = getPeriodRange(period)
    return { start_date, end_date }
  }, [period])

  const query = useQuery({
    queryKey: ['generation-logs', dialogueId, params],
    queryFn: () => getGenerationLogs(dialogueId, params),
    enabled: !!dialogueId,
    staleTime: 15_000,
  })
  const { data, isLoading, refetch, isFetching } = query
  const failure = useQueryFailure('Logs illisibles', query, dialogueId)

  const entries = useMemo(
    () => filterByProvider(data?.entries ?? [], provider),
    [data?.entries, provider]
  )
  const totalCount = entries.length
  const totalCostEur = useMemo(
    () => entries.reduce((sum, e) => sum + e.cost_eur, 0),
    [entries]
  )

  const onRowClick = useCallback((entry: GenerationLogEntry) => {
    setSelectedEntry((prev) => (prev?.request_id === entry.request_id ? null : entry))
  }, [])

  const exportLogs = useCallback(
    (format: 'json' | 'csv') => {
      const blob =
        format === 'json'
          ? new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' })
          : (() => {
              const header = [
                'timestamp',
                'node_id',
                'model_name',
                'prompt_tokens',
                'completion_tokens',
                'total_tokens',
                'cost_eur',
                'duration_ms',
                'success',
                'error_message',
                'prompt',
                'response',
                'template_id',
                'template_name',
              ].join(',')
              const rows = entries.map((e) =>
                [
                  e.timestamp,
                  e.node_id ?? '',
                  e.model_name,
                  e.prompt_tokens,
                  e.completion_tokens,
                  e.total_tokens,
                  e.cost_eur,
                  e.duration_ms,
                  e.success,
                  e.error_message ?? '',
                  e.prompt ?? '',
                  e.response ?? '',
                  e.template_id ?? '',
                  e.template_name ?? '',
                ]
                  .map(csvEscape)
                  .join(',')
              )
              const csv = [header, ...rows].join('\n')
              return new Blob([csv], { type: 'text/csv;charset=utf-8' })
            })()
      downloadLogBlob(blob, `generation-logs-${dialogueId}`, format)
    },
    [entries, dialogueId]
  )

  if (!dialogueId) {
    return (
      <div className="glp glp--empty">
        <p>Sélectionnez un dialogue pour afficher les logs de génération.</p>
      </div>
    )
  }

  if (isLoading && !failure) {
    return <div className="glp glp--loading">Chargement des logs...</div>
  }

  if (failure) {
    return (
      <div className="glp">
        <RetryNotice message={failure} onRetry={() => void refetch()} busy={isFetching} />
      </div>
    )
  }

  return (
    <div className="glp">
      <div className="glp__header">
        <h3>Logs de génération</h3>
        <div className="glp__summary">
          {formatNumber(totalCount)} génération{totalCount !== 1 ? 's' : ''}, {formatCostDetail(totalCostEur, 'EUR')} total
        </div>
      </div>

      <div className="glp__toolbar">
        <div className="glp__filters">
          <label>
            Période
          <StyledSelect
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
            className="glp__select"
            wrapperStyle={{ width: 'auto' }}
          >
            <option value="today">Aujourd&apos;hui</option>
            <option value="week">Cette semaine</option>
            <option value="month">Ce mois</option>
          </StyledSelect>
        </label>
        <label>
          Provider
          <StyledSelect
            value={provider}
            onChange={(e) => setProvider(e.target.value as ProviderFilter)}
            className="glp__select"
            wrapperStyle={{ width: 'auto' }}
          >
            <option value="all">Tous</option>
            <option value="openai">OpenAI</option>
            <option value="mistral">Mistral</option>
          </StyledSelect>
        </label>
        </div>
        <div className="glp__export">
          <button
            type="button"
            className="glp__export-btn"
            onClick={() => exportLogs('json')}
            disabled={entries.length === 0}
          >
            Exporter JSON
          </button>
          <button
            type="button"
            className="glp__export-btn"
            onClick={() => exportLogs('csv')}
            disabled={entries.length === 0}
          >
            Exporter CSV
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="glp__empty">
          Aucun log pour cette période ou ce provider — chaque génération de ce dialogue
          s&apos;inscrira ici avec son prompt, sa réponse et son coût.
        </div>
      ) : (
        <>
          <div className="glp__scroll">
            <table className="glp__table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Nœud</th>
                  <th>Template</th>
                  <th className="glp__num">Coût</th>
                  <th className="glp__num">Tokens</th>
                  <th>Provider</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.request_id}
                    onClick={() => onRowClick(entry)}
                    className={`glp__row ${!entry.success ? 'glp__row--error' : ''} ${selectedEntry?.request_id === entry.request_id ? 'glp__row--selected' : ''}`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onRowClick(entry)
                      }
                    }}
                  >
                    <td className="glp__date">{formatLogTimestamp(entry.timestamp)}</td>
                    <td className="glp__node-id">{entry.node_id ?? '—'}</td>
                    <td className="glp__template">{entry.template_name || entry.template_id || '—'}</td>
                    <td className="glp__num">{formatCostDetail(entry.cost_eur, 'EUR')}</td>
                    <td className="glp__num">{formatNumber(entry.total_tokens)}</td>
                    <td className="glp__model">{entry.model_name}</td>
                    <td>
                      <span className={`glp__status ${entry.success ? 'glp__status--ok' : 'glp__status--fail'}`}>
                        {entry.success ? 'Succès' : 'Échec'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedEntry && (
            <div className="glp__detail">
              <div className="glp__detail-header">
                <div className="glp__detail-title">
                  <span className="glp__label">Détail</span>
                  <span className="glp__detail-id">{selectedEntry.node_id ?? selectedEntry.request_id}</span>
                </div>
                <button
                  type="button"
                  className="glp__detail-close"
                  onClick={() => setSelectedEntry(null)}
                  aria-label="Fermer"
                >
                  ×
                </button>
              </div>
              <div className="glp__detail-meta">
                <span>
                  <span className="glp__label">Durée</span>
                  <span className="glp__mono">{formatDurationMs(selectedEntry.duration_ms, 2)}</span>
                </span>
                <span>
                  <span className="glp__label">Coût</span>
                  <span className="glp__mono">{formatCostDetail(selectedEntry.cost_eur, 'EUR')}</span>
                </span>
                {(selectedEntry.template_name || selectedEntry.template_id) && (
                  <span>
                    <span className="glp__label">Template</span>
                    <span>{selectedEntry.template_name || selectedEntry.template_id}</span>
                  </span>
                )}
                {!selectedEntry.success && selectedEntry.error_message && (
                  <span className="glp__detail-error">Erreur : {selectedEntry.error_message}</span>
                )}
              </div>
              {selectedEntry.prompt != null && selectedEntry.prompt !== '' && (
                <div className="glp__detail-block">
                  <div className="glp__detail-label">Prompt</div>
                  <pre className="glp__detail-content">{selectedEntry.prompt}</pre>
                </div>
              )}
              {selectedEntry.response != null && selectedEntry.response !== '' && (
                <div className="glp__detail-block">
                  <div className="glp__detail-label">Réponse LLM</div>
                  <pre className="glp__detail-content">{selectedEntry.response}</pre>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
