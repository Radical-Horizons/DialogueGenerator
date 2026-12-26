/**
 * « Comparer avec… » (board `Comparer`) : la même fenêtre, avant le choix de la seconde réplique.
 * Recherche sur le titre, le locuteur et le texte entier, sans accents ni casse.
 */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignPalette,
  redesignRadius,
  redesignText,
} from '../../../theme/redesignTokens'
import { filterReplyCandidates, replyCandidates } from '../../../utils/replyComparison'
import type { ScriptNode } from '../../../utils/scriptPath'
import { HighlightSegments } from '../palette/HighlightSegments'
import { lineMeta } from '../palette/scenePaletteModel'
import { monoText } from '../script/scriptModel'
import { COMPARISON_LABELS as L } from './comparisonLabels'

const Key = ({ children }: { children: string }) => <span style={{ color: redesignText.body }}>{children}</span>

export function ReplyComparisonPicker({
  nodes,
  firstId,
  title,
  onChoose,
}: {
  nodes: readonly ScriptNode[]
  firstId: string
  /** Titre de la réplique de départ. */
  title: string
  onChoose: (nodeId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  // La frappe passe avant la liste : une longue scène ne retient pas le champ.
  const searched = useDeferredValue(query)
  const candidates = useMemo(() => replyCandidates(nodes, firstId), [nodes, firstId])
  const found = useMemo(() => filterReplyCandidates(candidates, searched), [candidates, searched])
  const selectedIndex = Math.max(0, found.findIndex((match) => match.id === selectedId))
  const optionId = (index: number) => `${baseId}-option-${index}`

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedIndex, found])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return
    event.preventDefault()
    // La liste du texte tapé, pas celle encore à l'écran : elle a pu prendre du retard sur la frappe.
    const matches = query === searched ? found : filterReplyCandidates(candidates, query)
    const current = Math.max(0, matches.findIndex((match) => match.id === selectedId))
    if (event.key === 'Enter') {
      // ↵ resté enfoncé depuis le bouton d'ouverture : il ne choisit pas la première réplique.
      if (!event.repeat && matches[current]) onChoose(matches[current].id)
      return
    }
    const next = matches[current + (event.key === 'ArrowDown' ? 1 : -1)]
    if (next) setSelectedId(next.id)
  }

  return (
    <>
      <div style={{ padding: '14px 20px 9px', fontSize: '13px', color: redesignText.secondary, overflowWrap: 'anywhere' }}>
        Comparer <span style={{ fontWeight: 600, color: redesignText.strong }}>« {title} »</span> avec…
      </div>
      <div
        style={{
          height: 48,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '0 14px 0 20px',
          borderBottom: `1px solid ${redesignHairline.strong}`,
        }}
      >
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 15 15" fill="none" stroke={redesignText.secondary} strokeWidth="1.4">
          <circle cx="6.5" cy="6.5" r="5" />
          <path d="M10.2 10.2 L14 14" />
        </svg>
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={`${baseId}-list`}
          aria-activedescendant={found.length ? optionId(selectedIndex) : undefined}
          aria-label={L.search}
          spellCheck={false}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSelectedId(null)
          }}
          onKeyDown={onKeyDown}
          placeholder={L.searchPlaceholder}
          className="dg-bare-field"
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: redesignText.strong,
            fontFamily: 'inherit',
            fontSize: '16px',
            caretColor: redesignAccent.base,
          }}
        />
        <span
          style={{
            flex: 'none',
            height: 22,
            display: 'flex',
            alignItems: 'center',
            padding: '0 7px',
            borderRadius: redesignRadius.control,
            border: `1px solid ${redesignControl.border}`,
            ...monoText(),
            color: redesignText.secondary,
          }}
        >
          ÉCHAP
        </span>
      </div>
      <div
        ref={listRef}
        id={`${baseId}-list`}
        role="listbox"
        aria-label={L.list}
        style={{ flex: '0 1 auto', minHeight: 0, maxHeight: 560, overflowY: 'auto', padding: '5px 0 9px' }}
      >
        {found.map((match, index) => {
          const on = index === selectedIndex
          return (
            <div
              key={match.id}
              id={optionId(index)}
              role="option"
              aria-selected={on}
              data-node-id={match.id}
              onMouseMove={on ? undefined : () => setSelectedId(match.id)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChoose(match.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                padding: '9px 20px',
                background: on ? redesignPalette.selectedBg : 'transparent',
                boxShadow: on ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span
                  style={{ flex: 1, minWidth: 0, fontSize: '13.5px', fontWeight: 500, color: redesignText.strong, overflowWrap: 'anywhere' }}
                >
                  <HighlightSegments segments={match.title} />
                </span>
                <span style={{ flex: 'none', ...monoText(), color: redesignText.secondary }}>
                  <span style={{ textTransform: 'uppercase' }}>
                    <HighlightSegments segments={match.speaker} />
                  </span>
                  {match.speaker.some((segment) => segment.text) && ' · '}
                  {lineMeta(match.id)}
                </span>
                {on && (
                  <span aria-hidden="true" style={{ ...monoText(), color: redesignAccent.text }}>
                    ↵
                  </span>
                )}
              </span>
              <span
                style={{
                  fontFamily: redesignFont.serif,
                  fontSize: '16px',
                  color: redesignText.dialogue,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <HighlightSegments segments={match.excerpt} />
              </span>
            </div>
          )
        })}
      </div>
      {found.length === 0 && (
        <p role="status" style={{ margin: 0, padding: '6px 20px 20px', fontSize: '13.5px', color: redesignText.secondary, overflowWrap: 'anywhere' }}>
          {candidates.length === 0 ? L.alone : L.noMatch(searched.trim())}
        </p>
      )}
      <div
        style={{
          height: 36,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '0 20px',
          borderTop: `1px solid ${redesignHairline.strong}`,
          ...monoText(10, '0.08em'),
          color: redesignText.muted,
          whiteSpace: 'nowrap',
        }}
      >
        <span>
          <Key>↑↓</Key> CHOISIR · <Key>↵</Key> COMPARER · <Key>ÉCHAP</Key> FERMER
        </span>
        <span style={{ flex: 1 }} />
        <span data-testid="reply-comparison-count">{L.count(found.length, candidates.length, searched.trim() !== '')}</span>
      </div>
    </>
  )
}
