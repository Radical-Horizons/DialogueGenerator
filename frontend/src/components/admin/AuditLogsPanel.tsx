import { FormEvent, useCallback, useEffect, useState } from 'react'
import * as auditLogsApi from '../../api/auditLogs'
import type { AuditLogEntry } from '../../types/api'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import { failureMessage } from '../../types/errors'
import { adminButton, adminError, adminField, adminFieldLabel, adminNumberField, adminPrimaryButton } from './adminStyles'
import { AUDIT_ACTION_LABELS, AUDIT_ACTION_OPTIONS } from './auditActions'
import { AuditLogsTable } from './AuditLogsTable'

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AuditLogsPanel() {
  const [items, setItems] = useState<AuditLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(50)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [username, setUsername] = useState('')
  const [action, setAction] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [appliedUsername, setAppliedUsername] = useState('')
  const [appliedAction, setAppliedAction] = useState('')
  const [appliedStartDate, setAppliedStartDate] = useState('')
  const [appliedEndDate, setAppliedEndDate] = useState('')

  const loadLogs = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await auditLogsApi.listAuditLogs({
        page,
        page_size: pageSize,
        username: appliedUsername || undefined,
        action: appliedAction || undefined,
        start_date: appliedStartDate || undefined,
        end_date: appliedEndDate || undefined,
      })
      const maxPage = Math.max(1, Math.ceil(response.total / pageSize) || 1)
      if (page > maxPage) {
        setPage(maxPage)
        return
      }
      setItems(response.items)
      setTotal(response.total)
    } catch (loadError) {
      setError(failureMessage("Journaux d'audit illisibles", loadError))
      setItems([])
      setTotal(0)
    } finally {
      setIsLoading(false)
    }
  }, [
    page,
    pageSize,
    appliedUsername,
    appliedAction,
    appliedStartDate,
    appliedEndDate,
  ])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  const handleFilterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (startDate && endDate && startDate > endDate) {
      setError('La date de début doit être antérieure ou égale à la date de fin.')
      return
    }
    setPage(1)
    setAppliedUsername(username.trim())
    setAppliedAction(action)
    setAppliedStartDate(startDate)
    setAppliedEndDate(endDate)
  }

  const handleExport = async (format: 'json' | 'csv') => {
    setError(null)
    if (appliedStartDate && appliedEndDate && appliedStartDate > appliedEndDate) {
      setError('La date de début doit être antérieure ou égale à la date de fin.')
      return
    }
    try {
      const blob = await auditLogsApi.exportAuditLogs(format, {
        username: appliedUsername || undefined,
        action: appliedAction || undefined,
        start_date: appliedStartDate || undefined,
        end_date: appliedEndDate || undefined,
      })
      downloadBlob(blob, `audit-logs.${format}`)
    } catch (exportError) {
      setError(failureMessage('Export impossible', exportError))
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <>
      <form
        onSubmit={handleFilterSubmit}
        style={{
          display: 'grid',
          gap: 14,
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          marginBottom: 14,
          alignItems: 'end',
        }}
      >
        <label style={adminFieldLabel}>
          Utilisateur
          <input
            aria-label="Filtrer par utilisateur"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            style={adminField}
          />
        </label>
        <label style={adminFieldLabel}>
          Action
          <select
            aria-label="Filtrer par action"
            value={action}
            onChange={(event) => setAction(event.target.value)}
            style={adminField}
          >
            {AUDIT_ACTION_OPTIONS.map((option) => (
              <option key={option || 'all'} value={option}>
                {option ? AUDIT_ACTION_LABELS[option] : 'Toutes'}
              </option>
            ))}
          </select>
        </label>
        <label style={adminFieldLabel}>
          Début
          <input
            aria-label="Date de début"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            style={adminNumberField}
          />
        </label>
        <label style={adminFieldLabel}>
          Fin
          <input
            aria-label="Date de fin"
            type="date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
            style={adminNumberField}
          />
        </label>
        <button
          type="submit"
          className="dg-btn-primary"
          style={adminPrimaryButton}
        >
          Filtrer
        </button>
      </form>

      <div style={{ display: 'flex', gap: 9, marginBottom: 14, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => void handleExport('json')}
          style={adminButton}
        >
          Exporter JSON
        </button>
        <button
          type="button"
          onClick={() => void handleExport('csv')}
          style={adminButton}
        >
          Exporter CSV
        </button>
      </div>

      {error && (
        <p role="alert" style={adminError}>
          {error}
        </p>
      )}

      {isLoading ? (
        <p style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>Chargement…</p>
      ) : items.length === 0 ? (
        <p style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>Aucune entrée d’audit.</p>
      ) : (
        <AuditLogsTable items={items} />
      )}

      <div
        style={{
          display: 'flex',
          gap: 14,
          alignItems: 'center',
          marginTop: 14,
        }}
      >
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          style={adminButton}
        >
          Précédent
        </button>
        <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.secondary }}>
          Page {page} / {totalPages} ({total} entrée{total === 1 ? '' : 's'})
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => setPage((current) => current + 1)}
          style={adminButton}
        >
          Suivant
        </button>
      </div>
    </>
  )
}
