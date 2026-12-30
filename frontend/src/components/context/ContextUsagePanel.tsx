/**
 * Panneau « Sections envoyées » : sections du GDD envoyées, et part reprise dans la réplique (Story 3.7, FR17).
 */
import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import * as llmUsageApi from '../../api/llmUsage'
import type { ContextSectionUsageItem } from '../../api/llmUsage'
import { useGraphStore } from '../../store/graphStore'
import { getErrorMessage } from '../../types/errors'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import { StyledSelect } from '../shared/StyledSelect'
import { redesignFont } from '../../theme/redesignTokens'
import { labelForEntityType, replyTitleOf } from '../../utils/contextUsageLabels'
import { listTargetPickerOptions } from '../../utils/targetPickerOptions'
import { ContextSectionUsageModal } from './ContextSectionUsageModal'
import { ContextComparisonView } from './ContextComparisonView'

const figure = { fontFamily: redesignFont.mono }

export function ContextUsagePanel() {
  const dialogueId = useGraphStore((s) => s.documentId ?? s.dialogueMetadata.filename ?? null)
  const nodeId = useGraphStore((s) => s.selectedNodeId)
  const selectedNodeIds = useGraphStore((s) => s.selectedNodeIds)
  const nodes = useGraphStore((s) => s.nodes)

  const otherReplies = useMemo(
    () => listTargetPickerOptions(nodes).filter(({ value }) => value !== nodeId),
    [nodes, nodeId]
  )

  const [detail, setDetail] = useState<llmUsageApi.ContextSectionUsageReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [compareNodeId, setCompareNodeId] = useState<string>('')
  const [modal, setModal] = useState<{
    title: string
    entityLabel: string
    excerpt: string
  } | null>(null)

  useEffect(() => {
    if (!dialogueId || !nodeId) {
      setDetail(null)
      setMissing(false)
      setError(null)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      setMissing(false)
      try {
        const d = await llmUsageApi.getNodeContextSectionUsage(dialogueId, nodeId)
        if (!cancelled) {
          if (d.record_present === false) {
            setDetail(null)
            setMissing(true)
          } else {
            setDetail(d)
            setMissing(false)
          }
        }
      } catch (e) {
        if (cancelled) return
        if (axios.isAxiosError(e) && e.response?.status === 404) {
          setDetail(null)
          setMissing(true)
        } else {
          setError(getErrorMessage(e))
          setDetail(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dialogueId, nodeId])

  useEffect(() => {
    setCompareNodeId('')
  }, [nodeId])

  useEffect(() => {
    if (!nodeId) return
    const ids = selectedNodeIds ?? []
    if (ids.length < 2 || ids[0] !== nodeId) return
    const second = ids[1]
    if (!second || second === nodeId) return
    if (!otherReplies.some(({ value }) => value === second)) return
    setCompareNodeId((prev) => (prev ? prev : second))
  }, [nodeId, selectedNodeIds, otherReplies])

  const groupedInOne = detail?.entity_groups.every((group) => group.entity_type === 'other') ?? false

  const openModal = (entityLabel: string, sec: ContextSectionUsageItem) => {
    setModal({
      title: sec.section_title,
      entityLabel,
      excerpt: sec.excerpt,
    })
  }

  if (!dialogueId) {
    return (
      <div
        data-testid="context-usage-panel"
        style={{
          padding: '0.6rem 0.75rem',
          fontSize: remSize('body'),
          color: theme.text.secondary,
          borderTop: `1px solid ${theme.border.primary}`,
        }}
      >
        Ouvrir une scène pour voir les sections envoyées au modèle.
      </div>
    )
  }

  if (!nodeId) {
    return (
      <div
        data-testid="context-usage-panel"
        style={{
          padding: '0.6rem 0.75rem',
          fontSize: remSize('body'),
          color: theme.text.secondary,
          borderTop: `1px solid ${theme.border.primary}`,
        }}
      >
        Sélectionner une réplique pour voir les sections envoyées au modèle.
      </div>
    )
  }

  return (
    <div
      data-testid="context-usage-panel"
      style={{
        borderTop: `1px solid ${theme.border.primary}`,
        padding: '0.6rem 0.75rem',
        fontSize: remSize('body'),
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Sections envoyées</div>
      {loading && <div data-testid="context-usage-loading">Chargement…</div>}
      {error && (
        <div style={{ color: theme.state.error.color }} data-testid="context-usage-error">
          {error}
        </div>
      )}
      {missing && !loading && !error && (
        <div data-testid="context-usage-missing" style={{ color: theme.text.secondary }}>
          Aucune section enregistrée : réplique générée sans fiche, ou écrite à la main.
        </div>
      )}
      {detail && !loading && !error && (
        <>
          {detail.parser_note && groupedInOne ? (
            <div
              data-testid="context-usage-parser-note"
              style={{
                marginBottom: '0.45rem',
                fontSize: remSize('caption'),
                color: theme.text.secondary,
                lineHeight: 1.35,
              }}
            >
              Détail par fiche indisponible : les sections sont réunies sous « Contexte ».
            </div>
          ) : null}
          <div
            data-testid="context-usage-counts"
            style={{ marginBottom: '0.5rem', color: theme.text.secondary }}
          >
            Reprises : <span style={figure}>{detail.reflected_section_count}</span> · Peu ou pas reprises :{' '}
            <span style={figure}>{detail.weak_section_count}</span> (moins de{' '}
            <span style={figure}>{detail.reflected_threshold_percent} %</span>)
          </div>
          {detail.weak_section_count > 0 && (
            <div
              data-testid="context-usage-weak-zone"
              style={{
                marginBottom: '0.65rem',
                padding: '0.45rem',
                background: theme.background.secondary,
                borderRadius: 4,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Peu ou pas reprises</div>
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {detail.weak_sections.map((w) => (
                  <li key={w.section_key}>
                    <span style={{ color: theme.text.secondary }}>
                      {labelForEntityType(w.entity_type)} · {w.entity_label} ·{' '}
                    </span>
                    {w.section_title} <span style={figure}>({w.overlap_percent} %)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {detail.entity_groups.map((g) => (
            <details
              key={`${g.entity_type}:${g.entity_label}`}
              data-testid={`context-usage-group-${g.entity_type}`}
              style={{ marginBottom: '0.35rem' }}
            >
              <summary style={{ cursor: 'pointer', fontWeight: 500 }}>
                {labelForEntityType(g.entity_type)} — {g.entity_label}
              </summary>
              <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', listStyle: 'disc' }}>
                {g.sections.map((sec) => (
                  <li key={sec.section_key}>
                    <button
                      type="button"
                      data-testid={`context-usage-section-${sec.section_key}`}
                      onClick={() => openModal(g.entity_label, sec)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: theme.text.primary,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        font: 'inherit',
                      }}
                    >
                      {sec.section_title}
                    </button>
                    <span
                      style={{
                        ...figure,
                        marginLeft: '0.35rem',
                        color:
                          sec.status === 'reflected'
                            ? theme.state.success.color
                            : theme.text.secondary,
                      }}
                    >
                      ({sec.overlap_percent} %)
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <details style={{ marginTop: '0.75rem' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 500 }}>
              Comparer avec une autre réplique
            </summary>
            <div style={{ marginTop: '0.5rem' }}>
              <label htmlFor="context-usage-compare-select" style={{ display: 'block', marginBottom: '0.25rem' }}>
                Autre réplique
              </label>
              <StyledSelect
                id="context-usage-compare-select"
                data-testid="context-usage-compare-select"
                value={compareNodeId}
                onChange={(e) => setCompareNodeId(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: 320,
                  marginBottom: '0.5rem',
                  fontSize: remSize('accent'),
                }}
              >
                <option value="">—</option>
                {otherReplies.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </StyledSelect>
              {compareNodeId ? (
                <ContextComparisonView
                  dialogueId={dialogueId}
                  nodeIdA={nodeId}
                  nodeIdB={compareNodeId}
                  titleA={replyTitleOf(nodes, nodeId)}
                  titleB={replyTitleOf(nodes, compareNodeId)}
                />
              ) : null}
            </div>
          </details>
        </>
      )}
      {modal && detail && (
        <ContextSectionUsageModal
          open
          onClose={() => setModal(null)}
          sectionTitle={modal.title}
          entityLabel={modal.entityLabel}
          excerpt={modal.excerpt}
          generatedPlainPreview={detail.generated_plain_preview}
        />
      )}
    </div>
  )
}
