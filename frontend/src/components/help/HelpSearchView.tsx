/** Recherche de l'aide (board `Aide`, états `recherche` et `vide`) : champ, compte, résultats. */
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { helpHref, type HelpLinkState } from '../../utils/helpRoute'
import { HighlightSegments } from '../scene/palette/HighlightSegments'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { helpCountLabel, type HelpResult } from './helpSearch'

export interface HelpSearchBarProps {
  query: string
  /** `null` : aucune recherche en cours. */
  count: number | null
  stacked: boolean
  onQuery: (query: string) => void
  /** ENTRÉE : ouvre le premier résultat. */
  onSubmit: () => void
}

export function HelpSearchBar({ query, count, stacked, onQuery, onSubmit }: HelpSearchBarProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit()
  }
  return (
    <form
      role="search"
      aria-label="Aide"
      onSubmit={submit}
      style={{
        minHeight: stacked ? undefined : 56,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: stacked ? 'wrap' : 'nowrap',
        alignItems: 'center',
        gap: stacked ? 0 : 14,
        padding: stacked ? '11px 16px' : '0 40px',
        borderBottom: settingsHairline,
      }}
    >
      <span style={{ position: 'relative', display: 'flex', flex: stacked ? '1 1 100%' : '0 1 720px', minWidth: 0 }}>
        {!stacked && (
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 15 15"
            fill="none"
            strokeWidth="1.4"
            style={{ position: 'absolute', left: 11, top: 10, stroke: redesignText.secondary, pointerEvents: 'none' }}
          >
            <circle cx="6.5" cy="6.5" r="5" />
            <path d="M10.2 10.2 L14 14" />
          </svg>
        )}
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Rechercher dans l'aide"
          placeholder="Rechercher dans l'aide"
          data-testid="help-search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            height: stacked ? TOUCH_TARGET_MIN_PX : 34,
            boxSizing: 'border-box',
            padding: stacked ? '0 76px 0 12px' : '0 70px 0 34px',
            border: `1px solid ${query ? redesignAccent.base : redesignControl.inputBorder}`,
            borderRadius: redesignRadius.control,
            background: redesignSurface.panel,
            color: redesignText.strong,
            fontFamily: redesignFont.sans,
            fontSize: stacked ? '16px' : '14px',
          }}
        />
        {query && (
          <button
            type="button"
            data-testid="help-search-clear"
            onClick={(event) => {
              onQuery('')
              event.currentTarget.parentElement?.querySelector('input')?.focus()
            }}
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              height: '100%',
              minWidth: stacked ? TOUCH_TARGET_MIN_PX : undefined,
              padding: '0 11px',
              border: 'none',
              background: 'transparent',
              color: redesignText.secondary,
              fontFamily: 'inherit',
              fontSize: stacked ? '14px' : '12.5px',
              cursor: 'pointer',
            }}
          >
            Effacer
          </button>
        )}
      </span>
      <span
        role="status"
        data-testid="help-count"
        style={{
          ...settingsMonoLabel,
          letterSpacing: '0.06em',
          color: redesignText.secondary,
          whiteSpace: 'nowrap',
          paddingTop: stacked && count !== null ? 11 : 0,
        }}
      >
        {count === null ? '' : helpCountLabel(count)}
      </span>
    </form>
  )
}

export function HelpResults({
  results,
  linkState,
  stacked,
}: {
  results: readonly HelpResult[]
  linkState: HelpLinkState
  stacked: boolean
}) {
  return (
    <ul
      aria-label="Résultats"
      data-testid="help-results"
      style={{ listStyle: 'none', margin: 0, padding: stacked ? 0 : '12px 40px 34px', maxWidth: 760 }}
    >
      {results.map((result, index) => {
        const first = index === 0 && !stacked
        const guide = <span style={{ fontSize: '12.5px', color: redesignText.secondary }}>{result.guideTitle}</span>
        const title = (
          <span style={{ fontSize: '15px', fontWeight: 500, color: redesignText.strong }}>
            <HighlightSegments segments={result.title} />
          </span>
        )
        return (
          <li key={`${result.guideId}#${result.sectionId}`}>
            <Link
              to={helpHref(result.guideId, result.sectionId)}
              state={linkState}
              data-testid="help-result"
              style={{
                display: 'block',
                padding: stacked ? '13px 16px' : '13px 14px 14px',
                marginLeft: stacked ? 0 : -14,
                borderBottom: settingsHairline,
                textDecoration: 'none',
                background: first ? redesignAccent.selectedBg : 'transparent',
                boxShadow: first ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
              }}
            >
              {stacked ? (
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {guide}
                  {title}
                </span>
              ) : (
                <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 14 }}>
                  {title}
                  <span style={{ flex: 'none' }}>
                    {guide}
                    {first && (
                      <span aria-hidden="true" style={{ marginLeft: 14, fontFamily: redesignFont.mono, fontSize: '10px', color: redesignAccent.text }}>
                        ↵
                      </span>
                    )}
                  </span>
                </span>
              )}
              <span style={{ display: 'block', paddingTop: 5, fontSize: '13.5px', lineHeight: 1.55, color: redesignText.body, overflowWrap: 'anywhere' }}>
                <HighlightSegments segments={result.excerpt} />
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** `onAsk` absent : invité ou téléphone, la question à l'IA n'est pas proposée. */
export function HelpNoResult({ query, stacked, onAsk }: { query: string; stacked: boolean; onAsk?: () => void }) {
  return (
    <div data-testid="help-no-result" style={{ padding: stacked ? '20px 16px' : '34px 40px 0' }}>
      <p style={{ margin: 0, fontSize: '17px', color: redesignText.strong, overflowWrap: 'anywhere' }}>
        Aucun résultat pour « {query.trim()} ».
      </p>
      {onAsk && (
        <button
          type="button"
          data-testid="help-ask"
          onClick={onAsk}
          style={{
            marginTop: 23,
            minHeight: stacked ? TOUCH_TARGET_MIN_PX : 34,
            padding: '0 14px',
            border: 'none',
            borderRadius: redesignRadius.control,
            background: redesignAccent.fill,
            color: theme.button.primary.color,
            fontFamily: 'inherit',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Demander à l'IA (coût estimé avant l'envoi)
        </button>
      )}
    </div>
  )
}
