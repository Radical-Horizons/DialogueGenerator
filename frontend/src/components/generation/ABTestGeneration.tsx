import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { redesignAccent } from '../../theme/redesignTokens'
import type { ABTestResult } from '../../types/template'
import { useAbTestChrome } from './abTestChrome'
import { ABTreeReading } from './ABTreeReading'

/** Une génération d'un essai : son arbre, ses critères et le pouce de l'auteur. */
export function ABTestGeneration({
  generation,
  readOnly,
  onRate,
}: {
  generation: ABTestResult['generations'][number]
  readOnly: boolean
  onRate: (thumb: 'up' | 'down' | 'none') => void
}) {
  const { buttonStyle } = useAbTestChrome()
  const thumbButtonStyle = (active: boolean): CSSProperties => ({
    ...buttonStyle,
    borderColor: active ? redesignAccent.base : theme.button.default.border,
    backgroundColor: active ? redesignAccent.selectedBg : theme.button.default.background,
    color: active ? redesignAccent.light : theme.button.default.color,
  })

  return (
    <li
      data-testid={`ab-test-generation-${generation.id}`}
      style={{
        borderTop: `1px solid ${theme.border.secondary}`,
        padding: '0.75rem 0',
      }}
    >
      <div>
        {generation.templateName} #{generation.index + 1} — score{' '}
        {generation.overallScore ?? 'erreur'}
        {generation.durationMs ? ` · ${generation.durationMs} ms` : ''}
        {generation.error ? ` (${generation.error})` : ''}
      </div>
      {generation.document ? (
        <ABTreeReading generation={generation} buttonStyle={buttonStyle} />
      ) : null}
      {generation.criteria.length > 0 ? (
        <ul data-testid={`ab-test-criteria-${generation.id}`}>
          {generation.criteria.map((criterion) => (
            <li key={criterion.criterionId}>
              {criterion.label}: {criterion.score}
            </li>
          ))}
        </ul>
      ) : null}
      {!readOnly && (
        <>
          <button
            type="button"
            data-testid={`ab-test-thumb-up-${generation.id}`}
            onClick={() => onRate(generation.thumb === 'up' ? 'none' : 'up')}
            aria-pressed={generation.thumb === 'up'}
            style={thumbButtonStyle(generation.thumb === 'up')}
          >
            ✓ Réussie
          </button>{' '}
          <button
            type="button"
            data-testid={`ab-test-thumb-down-${generation.id}`}
            onClick={() => onRate(generation.thumb === 'down' ? 'none' : 'down')}
            aria-pressed={generation.thumb === 'down'}
            style={thumbButtonStyle(generation.thumb === 'down')}
          >
            ✕ Ratée
          </button>
        </>
      )}
    </li>
  )
}
