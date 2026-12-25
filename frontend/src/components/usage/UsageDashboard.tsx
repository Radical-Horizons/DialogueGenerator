/**
 * Usage et coûts (stories 13.1 et 13.2, board `Usage`) : durées, échecs et coût des appels au modèle de
 * toute l'équipe, leur évolution et leur export, sur un même jeu d'appels filtré. Écran `/usage` et bloc
 * de Réglages.
 * Invité : le serveur refuse ces lectures (403) ; l'écran le dit, sans envoyer aucune requête.
 */
import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  exportUsage,
  getUsageHistory,
  getUsageStatistics,
  type UsageFilters,
  type UsageSort,
} from '../../api/llmUsage'
import { getBudget } from '../../api/costs'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { getErrorMessage } from '../../types/errors'
import { triggerBlobDownload } from '../../utils/downloadBlob'
import { settingsOutlineButton } from '../settings/settingsStyles'
import { StyledSelect } from '../shared/StyledSelect'
import { UsageDurationTables } from './UsageDurationTables'
import { UsageEvolution } from './UsageEvolution'
import { UsageHistoryTable } from './UsageHistoryTable'
import { UsageBudgetRow, UsageFigures } from './UsageSummary'
import { defaultPeriod, USAGE_PAGE_SIZE } from './usageModel'
import './UsageDashboard.css'

export const USAGE_GUEST_TEXT = "Le suivi d'utilisation est réservé aux comptes"
export const USAGE_EMPTY_TEXT = 'Aucun appel pour cette période, ce modèle et ce compte.'

export function UsageDashboard() {
  const isGuest = useAuthStore(selectIsGuest)
  const reader = useAuthStore((state) => state.user?.id ?? '')
  return (
    <div className="usage" role="region" aria-label="Usage et coûts">
      <div className="usage__inner">
        {/* `key` : `keepPreviousData` garderait sinon les lignes du compte précédent. */}
        {isGuest ? <UsageGuestNotice /> : <UsageContent key={reader} reader={reader} />}
      </div>
    </div>
  )
}

function UsageHeading() {
  return (
    <div className="usage__heading">
      <h1>Usage et coûts</h1>
      <span className="usage__secondary">Les appels au modèle de toute l&apos;équipe.</span>
    </div>
  )
}

function UsageGuestNotice() {
  const navigate = useNavigate()
  return (
    <>
      <div className="usage__header">
        <UsageHeading />
      </div>
      <div className="usage__section usage__guest" data-testid="usage-guest">
        <p>{USAGE_GUEST_TEXT}. Les scènes et les fiches restent lisibles sans compte.</p>
        <button type="button" onClick={() => navigate('/login')} style={settingsOutlineButton}>
          Connexion
        </button>
      </div>
    </>
  )
}

interface UsageView {
  filters: UsageFilters
  sort: UsageSort
  page: number
}

/** @param reader Compte connecté : le cache des requêtes survit à une déconnexion. */
function UsageContent({ reader }: { reader: string }) {
  const [view, setView] = useState<UsageView>(() => {
    const { start, end } = defaultPeriod()
    return { filters: { startDate: start, endDate: end, model: '', account: '' }, sort: 'date_desc', page: 1 }
  })
  const { filters, sort, page } = view
  // Un filtre ou un tri changé : la page 5 d'avant ne désigne plus les mêmes appels.
  const setFilter = (change: Partial<UsageFilters>) => {
    setView((v) => ({ ...v, filters: { ...v.filters, ...change }, page: 1 }))
    // Un export en cours garde son suivi : son échec doit encore se dire, et le bouton rester pris.
    if (!exporting.isPending) exporting.reset()
  }

  const budget = useQuery({ queryKey: ['usage', reader, 'budget'], queryFn: getBudget, retry: false })
  const statistics = useQuery({
    queryKey: ['usage', reader, 'statistics', filters],
    queryFn: () => getUsageStatistics(filters),
    placeholderData: keepPreviousData,
    retry: false,
  })
  const history = useQuery({
    queryKey: ['usage', reader, 'history', filters, sort, page],
    queryFn: () => getUsageHistory(filters, { sort, page, pageSize: USAGE_PAGE_SIZE }),
    placeholderData: keepPreviousData,
    retry: false,
  })

  const exporting = useMutation({
    // Filtres et période du clic : l'écran peut en montrer d'autres quand le fichier arrive.
    mutationFn: ({ filters: exported }: { filters: UsageFilters; period: string }) => exportUsage(exported),
    onSuccess: (blob, { period }) => triggerBlobDownload({ blob, filename: `usage-ia_${period}.csv` }),
  })

  const error = [budget, statistics, history].find((query) => query.isError)?.error
  const stats = statistics.isError ? undefined : statistics.data
  const calls = history.isError ? undefined : history.data
  const refreshing = statistics.isPlaceholderData || history.isPlaceholderData

  return (
    <>
      <div className="usage__header">
        <UsageHeading />
        <UsageFilterBar
          filters={filters}
          models={stats?.models ?? []}
          accounts={stats?.accounts ?? []}
          onChange={setFilter}
        />
        <button
          type="button"
          className="usage__button usage__export"
          disabled={!stats || stats.calls_count === 0 || statistics.isPlaceholderData}
          aria-busy={exporting.isPending}
          onClick={() => {
            if (!stats || exporting.isPending) return
            exporting.mutate({ filters, period: `${stats.start_date}_${stats.end_date}` })
          }}
        >
          {exporting.isPending ? 'Export en cours…' : 'Exporter en CSV'}
        </button>
      </div>
      {exporting.isError && (
        <div className="usage__section usage__error" role="alert">
          Export impossible : {getErrorMessage(exporting.error, 'le serveur a refusé')}
        </div>
      )}
      {budget.data && <UsageBudgetRow budget={budget.data} />}
      {error && (
        <div className="usage__section usage__error" role="alert">
          Erreur : {getErrorMessage(error)}
        </div>
      )}
      {statistics.isPending && <div className="usage__section usage__secondary">Chargement…</div>}
      {stats &&
        (stats.calls_count === 0 ? (
          <div className="usage__section usage__empty" data-testid="usage-empty">
            {USAGE_EMPTY_TEXT}
          </div>
        ) : (
          <div aria-busy={refreshing} className="usage__results">
            <UsageFigures statistics={stats} />
            <UsageEvolution statistics={stats} />
            <UsageDurationTables statistics={stats} />
            {calls && (
              <UsageHistoryTable
                history={calls}
                sort={sort}
                onSort={(next) => setView((v) => ({ ...v, sort: next, page: 1 }))}
                onPage={(next) => setView((v) => ({ ...v, page: next }))}
              />
            )}
          </div>
        ))}
    </>
  )
}

function UsageFilterBar({
  filters,
  models,
  accounts,
  onChange,
}: {
  filters: UsageFilters
  models: readonly string[]
  accounts: readonly { value: string; label: string }[]
  onChange: (change: Partial<UsageFilters>) => void
}) {
  // Le libellé du compte choisi survit à une période où il n'a rien appelé.
  const [chosenAccount, setChosenAccount] = useState<{ value: string; label: string } | null>(null)
  const modelOptions = filters.model && !models.includes(filters.model) ? [...models, filters.model] : models
  const accountOptions =
    chosenAccount && !accounts.some((a) => a.value === chosenAccount.value) ? [...accounts, chosenAccount] : accounts
  return (
    <div className="usage__filters">
      <div>
        <label htmlFor="usage-start" className="usage__label">
          DU
        </label>
        <input
          id="usage-start"
          type="date"
          className="usage__control usage__num"
          value={filters.startDate}
          onChange={(e) => onChange({ startDate: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="usage-end" className="usage__label">
          AU
        </label>
        <input
          id="usage-end"
          type="date"
          className="usage__control usage__num"
          value={filters.endDate}
          onChange={(e) => onChange({ endDate: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="usage-model" className="usage__label">
          MODÈLE
        </label>
        <StyledSelect
          id="usage-model"
          className="usage__control"
          value={filters.model}
          onChange={(e) => onChange({ model: e.target.value })}
        >
          <option value="">Tous les modèles</option>
          {modelOptions.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </StyledSelect>
      </div>
      <div>
        <label htmlFor="usage-account" className="usage__label">
          COMPTE
        </label>
        <StyledSelect
          id="usage-account"
          className="usage__control"
          value={filters.account}
          onChange={(e) => {
            setChosenAccount(accountOptions.find((a) => a.value === e.target.value) ?? null)
            onChange({ account: e.target.value })
          }}
        >
          <option value="">Tous les comptes</option>
          {accountOptions.map((account) => (
            <option key={account.value} value={account.value}>
              {account.label}
            </option>
          ))}
        </StyledSelect>
      </div>
    </div>
  )
}
