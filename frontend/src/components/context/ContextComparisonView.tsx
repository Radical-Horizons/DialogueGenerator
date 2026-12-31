/**
 * Sections du GDD envoyées pour deux répliques : communes, et propres à chacune (Story 3.7, AC#5).
 */
import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import * as llmUsageApi from '../../api/llmUsage'
import type { ContextSectionUsageReport } from '../../api/llmUsage'
import { getErrorMessage } from '../../types/errors'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'

/** Clé de section → « Fiche · Section » : la clé compare, le libellé s'affiche. */
function sectionLabelsOf(report: ContextSectionUsageReport | null): Map<string, string> {
  const labels = new Map<string, string>()
  for (const group of report?.entity_groups ?? []) {
    for (const section of group.sections) {
      labels.set(section.section_key, `${group.entity_label} · ${section.section_title}`)
    }
  }
  return labels
}

export interface ContextComparisonViewProps {
  dialogueId: string
  nodeIdA: string
  nodeIdB: string
  titleA: string
  titleB: string
}

export function ContextComparisonView({
  dialogueId,
  nodeIdA,
  nodeIdB,
  titleA,
  titleB,
}: ContextComparisonViewProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [repA, setRepA] = useState<ContextSectionUsageReport | null>(null)
  const [repB, setRepB] = useState<ContextSectionUsageReport | null>(null)

  useEffect(() => {
    if (!dialogueId || !nodeIdA || !nodeIdB || nodeIdA === nodeIdB) {
      setRepA(null)
      setRepB(null)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const [a, b] = await Promise.all([
          llmUsageApi.getNodeContextSectionUsage(dialogueId, nodeIdA),
          llmUsageApi.getNodeContextSectionUsage(dialogueId, nodeIdB),
        ])
        if (!cancelled) {
          setRepA(a)
          setRepB(b)
        }
      } catch (e) {
        if (!cancelled) {
          if (axios.isAxiosError(e) && e.response?.status === 404) {
            setError('Aucune section enregistrée pour une des deux répliques.')
          } else {
            setError(getErrorMessage(e))
          }
          setRepA(null)
          setRepB(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dialogueId, nodeIdA, nodeIdB])

  const { common, onlyA, onlyB } = useMemo(() => {
    const ka = sectionLabelsOf(repA)
    const kb = sectionLabelsOf(repB)
    const common: string[] = []
    const onlyA: string[] = []
    const onlyB: string[] = []
    for (const [key, label] of ka) {
      if (kb.has(key)) common.push(label)
      else onlyA.push(label)
    }
    for (const [key, label] of kb) {
      if (!ka.has(key)) onlyB.push(label)
    }
    common.sort()
    onlyA.sort()
    onlyB.sort()
    return { common, onlyA, onlyB }
  }, [repA, repB])

  if (!nodeIdB || nodeIdA === nodeIdB) {
    return (
      <div
        data-testid="context-comparison-idle"
        style={{ fontSize: remSize('body'), color: theme.text.secondary }}
      >
        Choisir une autre réplique.
      </div>
    )
  }

  if (loading) {
    return (
      <div data-testid="context-comparison-loading" style={{ fontSize: remSize('body') }}>
        Chargement…
      </div>
    )
  }

  if (error) {
    return (
      <div
        data-testid="context-comparison-error"
        style={{ fontSize: remSize('body'), color: theme.state.error.color }}
      >
        {error}
      </div>
    )
  }

  return (
    <div data-testid="context-comparison-view" style={{ fontSize: remSize('body') }}>
      <div style={{ marginBottom: '0.5rem', fontWeight: 600 }}>Sections envoyées</div>
      <div data-testid="context-comparison-common" style={{ marginBottom: '0.35rem' }}>
        <span style={{ color: theme.text.secondary }}>Pour les deux : </span>
        {common.length ? common.join(', ') : '—'}
      </div>
      <div data-testid="context-comparison-only-a" style={{ marginBottom: '0.35rem' }}>
        <span style={{ color: theme.text.secondary }}>Seulement « {titleA} » : </span>
        {onlyA.length ? onlyA.join(', ') : '—'}
      </div>
      <div data-testid="context-comparison-only-b">
        <span style={{ color: theme.text.secondary }}>Seulement « {titleB} » : </span>
        {onlyB.length ? onlyB.join(', ') : '—'}
      </div>
    </div>
  )
}
