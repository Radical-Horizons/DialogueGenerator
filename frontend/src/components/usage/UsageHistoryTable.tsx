/** Historique des appels au modèle : tri par date ou par durée, lien vers la réplique écrite. */
import { Link } from 'react-router-dom'
import type {
  LLMUsageHistoryResponse,
  LLMUsageRecord,
  UsageReply,
  UsageSort,
} from '../../api/llmUsage'
import { EMPTY_NUMBER, formatCost, formatDurationMs, formatNumber } from '../../utils/formatCurrency'
import { setPendingValidationFocus } from '../../utils/pendingValidationFocus'
import { buildSceneHref } from '../../utils/sceneRoute'
import { formatCallDate, nextSort, OUTCOME_LABELS, sortState, type UsageSortColumn } from './usageModel'

interface UsageHistoryTableProps {
  history: LLMUsageHistoryResponse
  sort: UsageSort
  onSort: (sort: UsageSort) => void
  onPage: (page: number) => void
}

export function UsageHistoryTable({ history, sort, onSort, onPage }: UsageHistoryTableProps) {
  const { records, page, total, total_pages: totalPages } = history
  return (
    <section className="usage__section">
      <div className="usage__history-head">
        <h2 className="usage__label">HISTORIQUE DES APPELS</h2>
        <span className="usage__num usage__secondary" data-testid="usage-history-count">
          PAGE {page} SUR {Math.max(1, totalPages)} · {formatNumber(total)} {total > 1 ? 'APPELS' : 'APPEL'}
        </span>
      </div>
      <div role="table" aria-label="Historique des appels">
        <div role="row" className="usage__call usage__call--head usage__label">
          <SortHeader column="date" label="DATE" sort={sort} onSort={onSort} />
          <span role="columnheader">ACTION</span>
          <span role="columnheader">MODÈLE</span>
          <span role="columnheader">COMPTE</span>
          <span role="columnheader">RÉPLIQUE</span>
          <span role="columnheader" className="usage__right">TOKENS</span>
          <span role="columnheader" className="usage__right">COÛT</span>
          <SortHeader column="duration" label="DURÉE" sort={sort} onSort={onSort} />
          <span role="columnheader">STATUT</span>
        </div>
        {records.map((record, index) => (
          // Les appels d'un même lot partagent leur `request_id`.
          <CallRow key={`${record.request_id}-${record.timestamp}-${index}`} record={record} />
        ))}
      </div>
      {totalPages > 1 && (
        <nav className="usage__pager" aria-label="Pages de l'historique">
          <button type="button" className="usage__button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Précédent
          </button>
          <span className="usage__num usage__secondary">
            {page} / {totalPages}
          </span>
          <button type="button" className="usage__button" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
            Suivant
          </button>
        </nav>
      )}
    </section>
  )
}

const SORT_MARKS = { ascending: '▲', descending: '▼', none: '↕' } as const

function SortHeader({
  column,
  label,
  sort,
  onSort,
}: {
  column: UsageSortColumn
  label: string
  sort: UsageSort
  onSort: (sort: UsageSort) => void
}) {
  const state = sortState(sort, column)
  return (
    <span role="columnheader" aria-sort={state} className={`usage__sort usage__sort--${column}`}>
      <button type="button" className="usage__label" data-active={state !== 'none'} onClick={() => onSort(nextSort(sort, column))}>
        {label} <span aria-hidden="true">{SORT_MARKS[state]}</span>
      </button>
    </span>
  )
}

function CallRow({ record }: { record: LLMUsageRecord }) {
  const outcome = OUTCOME_LABELS[record.outcome]
  return (
    <div role="row" className="usage__call">
      <span role="cell" className="usage__num usage__call-date" title={new Date(record.timestamp).toLocaleString('fr-FR')}>
        {formatCallDate(record.timestamp)}
      </span>
      <span role="cell" className="usage__name usage__call-action">{record.action_label}</span>
      <span role="cell" className="usage__num usage__call-model">{record.model_name}</span>
      <span role="cell" className="usage__call-account">{record.account_label}</span>
      <span role="cell" className="usage__call-reply" data-empty={record.reply === null}>
        <Reply reply={record.reply} />
      </span>
      <span role="cell" className="usage__num usage__right usage__call-tokens">{formatNumber(record.total_tokens)}</span>
      <span role="cell" className="usage__num usage__right usage__call-cost">{formatCost(record.estimated_cost, 'USD')}</span>
      <span role="cell" className="usage__num usage__strong usage__right usage__call-duration">
        {formatDurationMs(record.duration_ms)}
      </span>
      <span
        role="cell"
        className="usage__label usage__outcome"
        data-outcome={record.outcome}
        title={record.outcome === 'failure' ? (record.error_message ?? undefined) : undefined}
      >
        <span aria-hidden="true">{outcome.mark}</span>
        {outcome.label}
      </span>
    </div>
  )
}

function Reply({ reply }: { reply: UsageReply | null }) {
  if (!reply) return <span className="usage__secondary">{EMPTY_NUMBER}</span>
  if (reply.state === 'forbidden') {
    const titles = [reply.scene_title ?? 'Sans titre', reply.node_title].filter(Boolean).join(' · ')
    return (
      <span className="usage__unshared" title={`${titles} (scène non partagée avec vous)`}>
        <span className="usage__unshared-titles">{titles}</span>{' '}
        <span className="usage__secondary">(non partagée)</span>
      </span>
    )
  }
  if (reply.state === 'missing' || !reply.dialogue_id || !reply.node_id) {
    return <span className="usage__secondary">Réplique absente de la scène</span>
  }
  const { dialogue_id: dialogueId, node_id: nodeId } = reply
  const label = `${reply.scene_title} · ${reply.node_title}`
  return (
    <Link
      to={buildSceneHref(dialogueId, 'graphe')}
      title={label}
      onClick={(event) => {
        // Un nouvel onglet ne lit pas cette demande : elle resterait pour la prochaine scène ouverte ici.
        if (!(event.ctrlKey || event.metaKey || event.shiftKey)) setPendingValidationFocus(nodeId)
      }}
    >
      {label} ›
    </Link>
  )
}
