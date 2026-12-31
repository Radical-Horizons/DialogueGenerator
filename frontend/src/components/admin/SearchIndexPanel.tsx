/**
 * Panneau admin : index de recherche des scènes (Story 8.6 / FR85).
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import * as dialogueSearchAPI from '../../api/dialogueSearch'
import type { DialogueSearchStats } from '../../api/dialogueSearch'
import { redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import { getErrorMessage } from '../../types/errors'
import { formatArchiveLabel, formatArchiveSizeBytes } from '../generation/gddNotionSyncStyles'
import { adminError, adminPrimaryButton } from './adminStyles'

const figure: CSSProperties = { margin: 0, fontFamily: redesignFont.mono, fontSize: '12px', color: redesignText.strong }

const STATUS_LABELS: Record<string, string> = { idle: 'Prêt', done: 'À jour', running: 'Réindexation en cours', error: 'En échec' }

/**
 * Affiche les stats d'index et permet de lancer une réindexation.
 */
export function SearchIndexPanel() {
  const [stats, setStats] = useState<DialogueSearchStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isReindexing, setIsReindexing] = useState(false)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      setStats(await dialogueSearchAPI.getDialogueSearchStats())
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (stats?.rebuild_status !== 'running') return
    const timer = window.setInterval(() => {
      void refresh()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [stats?.rebuild_status, refresh])

  const handleReindex = async () => {
    setIsReindexing(true)
    setError(null)
    try {
      await dialogueSearchAPI.startDialogueReindex()
      await refresh()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsReindexing(false)
    }
  }

  return (
    <div data-testid="search-index-panel">
      <p style={{ margin: '0 0 20px', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
        Réindexation en arrière-plan : la recherche reste disponible.
      </p>
      {error && (
        <div
          role="alert"
          data-testid="search-index-error"
          style={adminError}
        >
          {error}
        </div>
      )}
      {isLoading && !stats ? (
        <div style={{ color: redesignText.muted }}>Chargement…</div>
      ) : stats ? (
        <dl
          data-testid="search-index-stats"
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: '9px 20px',
            margin: 0,
            fontSize: '13px',
            color: redesignText.secondary,
          }}
        >
          <dt>Scènes indexées</dt>
          <dd style={figure}>{stats.indexed_count}</dd>
          <dt>Dernière réindexation</dt>
          <dd style={figure}>{stats.last_rebuild_at ? formatArchiveLabel(stats.last_rebuild_at) : '—'}</dd>
          <dt>Taille approximative</dt>
          <dd style={figure}>{formatArchiveSizeBytes(stats.index_bytes)}</dd>
          <dt>Dernière recherche</dt>
          <dd style={figure}>
            {stats.last_search_ms != null
              ? `${stats.last_search_ms.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ms`
              : '—'}
          </dd>
          <dt>Statut</dt>
          <dd data-testid="search-index-status" style={{ margin: 0, color: redesignText.strong }}>
            {STATUS_LABELS[stats.rebuild_status] ?? stats.rebuild_status}
          </dd>
          {stats.rebuild_error && (
            <>
              <dt>Erreur</dt>
              <dd style={{ margin: 0, color: redesignState.error }}>
                {stats.rebuild_error}
              </dd>
            </>
          )}
        </dl>
      ) : null}
      <button
        type="button"
        data-testid="search-index-reindex"
        disabled={isReindexing || stats?.rebuild_status === 'running'}
        onClick={() => {
          void handleReindex()
        }}
        className="dg-btn-primary"
        style={{ ...adminPrimaryButton, marginTop: 20 }}
      >
        {stats?.rebuild_status === 'running' || isReindexing
          ? 'Réindexation…'
          : 'Réindexer'}
      </button>
    </div>
  )
}
