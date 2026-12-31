import type { CSSProperties } from 'react'
import { redesignAccent, redesignControl, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import type { ABTestResult } from '../../types/template'
import { formatScore } from '../../utils/abTestCharts'
import { settingsHairline } from '../settings/settingsStyles'
import { ABTreeReading } from './ABTreeReading'
import { templateMono, useTemplateWindowStyles } from './templateWindowStyles'

const duration = (ms: number) => `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`

/** Une génération d'un essai : son arbre, ses critères et le pouce de l'auteur. */
export function ABTestGeneration({
  generation,
  onRate,
}: {
  generation: ABTestResult['generations'][number]
  onRate: (thumb: 'up' | 'down' | 'none') => void
}) {
  const { buttonStyle } = useTemplateWindowStyles()
  const thumbButtonStyle = (active: boolean): CSSProperties => ({
    ...buttonStyle,
    borderColor: active ? redesignAccent.base : redesignControl.border,
    background: active ? redesignAccent.selectedBg : 'transparent',
    color: active ? redesignAccent.light : redesignText.row,
  })

  return (
    <li
      data-testid={`ab-test-generation-${generation.id}`}
      style={{ borderTop: settingsHairline, padding: `${redesignSpacing.md}px 0` }}
    >
      <div style={{ color: redesignText.strong }}>
        {generation.templateName} <span style={templateMono}>#{generation.index + 1}</span> — note{' '}
        <span style={templateMono}>
          {generation.overallScore == null ? 'erreur' : formatScore(generation.overallScore)}
          {generation.durationMs ? ` · ${duration(generation.durationMs)}` : ''}
        </span>
        {generation.error ? ` (${generation.error})` : ''}
      </div>
      {generation.document ? (
        <ABTreeReading generation={generation} buttonStyle={buttonStyle} />
      ) : null}
      {generation.criteria.length > 0 ? (
        <ul
          data-testid={`ab-test-criteria-${generation.id}`}
          style={{ margin: `${redesignSpacing.sm}px 0`, paddingLeft: redesignSpacing.lg, lineHeight: 1.6, color: redesignText.secondary }}
        >
          {generation.criteria.map((criterion) => (
            <li key={criterion.criterionId}>
              {criterion.label} : <span style={templateMono}>{formatScore(criterion.score)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: redesignSpacing.sm, marginTop: redesignSpacing.sm }}>
        <button
          type="button"
          data-testid={`ab-test-thumb-up-${generation.id}`}
          onClick={() => onRate(generation.thumb === 'up' ? 'none' : 'up')}
          aria-pressed={generation.thumb === 'up'}
          style={thumbButtonStyle(generation.thumb === 'up')}
        >
          ✓ Réussie
        </button>
        <button
          type="button"
          data-testid={`ab-test-thumb-down-${generation.id}`}
          onClick={() => onRate(generation.thumb === 'down' ? 'none' : 'down')}
          aria-pressed={generation.thumb === 'down'}
          style={thumbButtonStyle(generation.thumb === 'down')}
        >
          ✕ Ratée
        </button>
      </div>
    </li>
  )
}
