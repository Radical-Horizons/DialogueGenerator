/**
 * Composant pour afficher les détails d'un élément de contexte GDD.
 * Nom, résumé et sections GDD en expand/collapse (AC FR11 #3).
 */
import { useState, useMemo, useLayoutEffect, type ReactNode } from 'react'
import type {
  CharacterResponse,
  LocationResponse,
  ItemResponse,
  SpeciesResponse,
  CommunityResponse,
} from '../../types/api'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import { getGddEntitySummary, extractTextFromGddValue, isSerializedNotionRichTextBlock } from '../../utils/gddSummary'
import { GDD_INLINE_PROPERTY_KEYS } from './constants'

type ContextItem = CharacterResponse | LocationResponse | ItemResponse | SpeciesResponse | CommunityResponse

interface ContextDetailProps {
  item: ContextItem | null
}

const RESERVED_ROOT_KEYS = new Set([
  'Nom',
  'name',
  'values',
  'notion_page_id',
  'sections',
  'section_titles',
])

const PROPERTIES_KEY = 'Propriétés'

function computeDefaultExpandedKeys(sectionKeys: string[]): Set<string> {
  if (sectionKeys.length === 0) return new Set()
  return new Set([sectionKeys.includes('preamble') ? 'preamble' : sectionKeys[0]])
}

function renderValue(value: unknown, depth: number): ReactNode {
  if (value === null || value === undefined) return null
  if (depth > 3) return <span style={{ color: theme.text.tertiary }}>...</span>

  if (typeof value === 'object' && !Array.isArray(value) && value !== null) {
    const obj = value as Record<string, unknown>
    if (typeof obj['rich_text'] === 'object' && Array.isArray(obj['rich_text'])) {
      const notionText = extractTextFromGddValue(obj)
      return (
        <span style={{ color: theme.text.secondary }}>
          {notionText ?? '—'}
        </span>
      )
    }
    return (
      <div style={{ marginLeft: '0.5rem' }}>
        {Object.entries(obj).map(([k, v]) => (
          <div key={k} style={{ marginBottom: '0.5rem' }}>
            <strong style={{ color: theme.text.primary }}>{k}:</strong>{' '}
            {renderValue(v, depth + 1)}
          </div>
        ))}
      </div>
    )
  }
  if (Array.isArray(value)) {
    const asRichText = value.every(
      (v) => typeof v === 'object' && v !== null && 'plain_text' in v
    )
    if (asRichText && value.length > 0) {
      const text = (value as { plain_text?: string }[])
        .map((item) => item.plain_text ?? '')
        .join('')
        .trim()
      return <span style={{ color: theme.text.secondary }}>{text || '—'}</span>
    }
    return (
      <ul style={{ marginLeft: '1rem', marginTop: '0.25rem', color: theme.text.secondary }}>
        {value.map((v, i) => (
          <li key={i}>{typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}</li>
        ))}
      </ul>
    )
  }
  if (typeof value === 'string' && isSerializedNotionRichTextBlock(value)) {
    return <span style={{ color: theme.text.tertiary }}>—</span>
  }
  return <span style={{ color: theme.text.secondary }}>{String(value)}</span>
}

function buildDetailModel(data: Record<string, unknown> | undefined): {
  inlineProperties: [string, unknown][]
  expandableSections: [string, unknown][]
  hasNotionValues: boolean
  sectionTitles: Record<string, string>
} {
  if (!data || typeof data !== 'object') {
    return {
      inlineProperties: [],
      expandableSections: [],
      hasNotionValues: false,
      sectionTitles: {},
    }
  }

  const rawValues = data['values']
  const notionPairs: [string, string][] =
    rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues)
      ? Object.entries(rawValues as Record<string, unknown>)
          .filter(([, val]) => val != null && String(val).trim() !== '')
          .map(([k, val]) => [k, String(val)] as [string, string])
          .sort(([a], [b]) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
      : []
  const valueKeySet = new Set(notionPairs.map(([k]) => k))
  const hasNotionValues = notionPairs.length > 0

  const rawTitles = data['section_titles']
  const sectionTitles: Record<string, string> =
    rawTitles && typeof rawTitles === 'object' && !Array.isArray(rawTitles)
      ? Object.fromEntries(
          Object.entries(rawTitles as Record<string, unknown>)
            .filter(([, v]) => typeof v === 'string' && String(v).trim() !== '')
            .map(([k, v]) => [k, String(v).trim()])
        )
      : {}

  const rawSections = data['sections'] as Record<string, unknown> | undefined
  const sectionEntries: [string, unknown][] =
    rawSections && typeof rawSections === 'object' && !Array.isArray(rawSections)
      ? Object.entries(rawSections)
      : Object.entries(data).filter(([k]) => !RESERVED_ROOT_KEYS.has(k))

  const sectionInline = sectionEntries.filter(
    ([k]) => GDD_INLINE_PROPERTY_KEYS.has(k) && !valueKeySet.has(k)
  )

  const inlineMap = new Map<string, unknown>()
  for (const [k, v] of sectionInline) {
    inlineMap.set(k, v)
  }
  for (const [k, v] of notionPairs) {
    inlineMap.set(k, v)
  }
  const inlineProperties = [...inlineMap.entries()].sort(([a], [b]) =>
    a.localeCompare(b, 'fr', { sensitivity: 'base' })
  )

  const expandableSections = sectionEntries.filter(([k]) => !GDD_INLINE_PROPERTY_KEYS.has(k))

  return {
    inlineProperties,
    expandableSections,
    hasNotionValues,
    sectionTitles,
  }
}

interface DetailAccordionProps {
  id: string
  label: string
  isExpanded: boolean
  onToggle: () => void
  children: ReactNode
}

function DetailAccordion({ id, label, isExpanded, onToggle, children }: DetailAccordionProps) {
  return (
    <div
      style={{
        marginBottom: '0.5rem',
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '4px',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        style={{
          width: '100%',
          padding: '0.5rem 0.75rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          border: 'none',
          background: theme.background.tertiary,
          color: theme.text.primary,
          cursor: 'pointer',
          textAlign: 'left',
          fontWeight: 600,
          fontSize: remSize('body'),
        }}
        aria-expanded={isExpanded}
        aria-controls={id}
      >
        <span
          style={{
            transform: isExpanded ? 'rotate(90deg)' : 'none',
            display: 'inline-block',
            transition: 'transform var(--dg-motion-fast, 100ms)',
          }}
          aria-hidden
        >
          ▶
        </span>
        {label}
      </button>
      {isExpanded && (
        <div
          id={id}
          role="region"
          aria-label={label}
          style={{ padding: '0.75rem', backgroundColor: theme.background.panel, fontSize: remSize('accent') }}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export function ContextDetail({ item }: ContextDetailProps) {
  const data = (item?.data as Record<string, unknown> | undefined) ?? undefined
  const summary = getGddEntitySummary(data)

  const model = useMemo(() => buildDetailModel(data), [data])

  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set())

  useLayoutEffect(() => {
    if (!item) {
      setExpandedKeys(new Set())
      return
    }
    setExpandedKeys(computeDefaultExpandedKeys(buildDetailModel(data).expandableSections.map(([k]) => k)))
  }, [item, data])

  const toggleSection = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const proprietesLabel = model.hasNotionValues ? 'Propriétés (table Notion)' : 'Propriétés'

  const hasExpandableContent = model.expandableSections.length > 0

  if (!item) {
    return (
      <div style={{ padding: '1rem', color: theme.text.secondary, textAlign: 'center' }}>
        Sélectionnez un élément pour voir ses détails
      </div>
    )
  }

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.background.panel,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          flex: '1 1 0%',
          minHeight: 0,
          height: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '1rem',
          boxSizing: 'border-box',
          scrollbarGutter: 'stable',
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: '0.5rem', color: theme.text.primary }}>{item.name}</h3>
        {summary && (
          <div style={{ marginBottom: '1rem', fontSize: remSize('body'), color: theme.text.secondary, lineHeight: 1.4 }}>
            {summary}
          </div>
        )}

        {model.inlineProperties.length > 0 && (
          <div style={{ borderTop: `1px solid ${theme.border.primary}`, paddingTop: '1rem', marginBottom: '0.5rem' }}>
            <DetailAccordion
              id="context-detail-proprietes"
              label={proprietesLabel}
              isExpanded={expandedKeys.has(PROPERTIES_KEY)}
              onToggle={() => toggleSection(PROPERTIES_KEY)}
            >
              {model.inlineProperties.map(([key, value]) => (
                <div key={key} style={{ marginBottom: '0.35rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <strong style={{ color: theme.text.primary, flexShrink: 0 }}>{key}:</strong>
                  <span style={{ color: theme.text.secondary }}>{renderValue(value, 0)}</span>
                </div>
              ))}
            </DetailAccordion>
          </div>
        )}

        <div style={{ borderTop: `1px solid ${theme.border.primary}`, paddingTop: '1rem' }}>
          <h4 style={{ marginTop: 0, marginBottom: '0.75rem', fontSize: remSize('section'), color: theme.text.primary }}>
            Sections GDD
          </h4>
          {model.inlineProperties.length === 0 && !hasExpandableContent && (
            <div style={{ color: theme.text.secondary, fontSize: remSize('body') }}>Aucune section</div>
          )}
          {model.inlineProperties.length > 0 && !hasExpandableContent && (
            <div style={{ color: theme.text.secondary, fontSize: remSize('body') }}>Aucune section dépliable</div>
          )}

          {model.expandableSections.map(([sectionKey, value], index) => (
            <DetailAccordion
              key={sectionKey}
              id={`context-detail-section-${index}`}
              label={model.sectionTitles[sectionKey] ?? sectionKey}
              isExpanded={expandedKeys.has(sectionKey)}
              onToggle={() => toggleSection(sectionKey)}
            >
              {typeof value === 'object' && value !== null && !Array.isArray(value)
                ? Object.entries(value as Record<string, unknown>).map(([k, v]) => (
                    <div key={k} style={{ marginBottom: '0.5rem' }}>
                      <strong style={{ color: theme.text.primary }}>{k}:</strong> {renderValue(v, 0)}
                    </div>
                  ))
                : renderValue(value, 0)}
            </DetailAccordion>
          ))}
        </div>
      </div>
    </div>
  )
}
