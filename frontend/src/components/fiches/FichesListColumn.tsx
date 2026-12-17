/**
 * Liste filtrable d'une catégorie (board `Fiches`, 300 px) : « DANS LES SCÈNES » puis
 * « AUTRES <CATÉGORIE> », chaque ligne « TYPE · N SCÈNES ».
 */
import type { GddFicheCategory } from '../../types/gddFiches'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import {
  categoryPlural,
  filterPlaceholder,
  groupFiches,
  noMatchMessage,
  sceneCountLabel,
} from './gddFichesModel'
import { fichesHairline, fichesMonoLabel } from './fichesStyles'

export interface FichesListColumnProps {
  category: GddFicheCategory
  query: string
  onQueryChange: (query: string) => void
  selectedId: string | null
  onSelect: (ficheId: string) => void
  stacked: boolean
}

export function FichesListColumn({
  category,
  query,
  onQueryChange,
  selectedId,
  onSelect,
  stacked,
}: FichesListColumnProps) {
  const groups = groupFiches(category, query)
  const shown = groups.reduce((sum, group) => sum + group.fiches.length, 0)
  return (
    <section
      aria-label={`Liste des ${categoryPlural(category)}`}
      style={{
        width: stacked ? '100%' : 300,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: stacked ? 'none' : fichesHairline,
        borderBottom: stacked ? fichesHairline : 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        maxHeight: stacked ? '50vh' : undefined,
      }}
    >
      <div style={{ flex: 'none', padding: '11px 14px', borderBottom: fichesHairline }}>
        <label style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <span
            style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}
          >
            {`Filtrer les ${categoryPlural(category)}`}
          </span>
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 13 13" style={{ position: 'absolute', left: 10, top: 9 }}>
            <circle cx="5.5" cy="5.5" r="4.25" fill="none" stroke={redesignText.muted} strokeWidth="1.3" />
            <line x1="8.7" y1="8.7" x2="12" y2="12" stroke={redesignText.muted} strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={filterPlaceholder(category)}
            data-testid="fiches-filter"
            style={{
              width: '100%',
              height: 30,
              boxSizing: 'border-box',
              padding: '0 44px 0 30px',
              borderRadius: redesignRadius.control,
              border: `1px solid ${redesignControl.inputBorder}`,
              background: redesignSurface.panel,
              color: redesignText.strong,
              fontFamily: 'inherit',
              fontSize: '12.5px',
              outline: 'none',
            }}
          />
          <span
            aria-hidden="true"
            data-testid="fiches-shown-count"
            style={{
              position: 'absolute',
              right: 10,
              top: 9,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.04em',
              color: redesignText.label,
            }}
          >
            {shown}
          </span>
        </label>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {groups.map((group) => (
          <div key={group.key} data-testid={`fiches-group-${group.key}`}>
            <div
              style={{
                ...fichesMonoLabel,
                position: 'sticky',
                top: 0,
                zIndex: 1,
                background: redesignSurface.base,
                padding: '14px 20px 7px',
              }}
            >
              {group.label}
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {group.fiches.map((fiche) => {
                const on = fiche.id === selectedId
                return (
                  <li key={fiche.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(fiche.id)}
                      aria-pressed={on}
                      data-testid="fiches-item"
                      style={{
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                        padding: '8px 20px',
                        border: 'none',
                        borderTop: fichesHairline,
                        background: on ? redesignAccent.selectedBg : 'transparent',
                        boxShadow: on ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
                        textAlign: 'left',
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '13.5px',
                          fontWeight: on ? 500 : 400,
                          color: on ? redesignText.strong : redesignText.row,
                        }}
                      >
                        {fiche.name}
                      </span>
                      <span
                        style={{
                          fontFamily: redesignFont.mono,
                          fontSize: '10px',
                          letterSpacing: '0.05em',
                          color: redesignText.muted,
                        }}
                      >
                        {fiche.type.toUpperCase() || '—'}
                        {fiche.uses.length > 0 && (
                          <span style={{ color: redesignAccent.text }}> · {sceneCountLabel(fiche.uses.length)}</span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        {shown === 0 && (
          <p
            data-testid="fiches-no-match"
            style={{ margin: 0, padding: 20, fontSize: '13px', lineHeight: 1.55, color: redesignText.secondary }}
          >
            {category.fiches.length === 0
              ? `Aucune fiche dans cette catégorie. Les fiches synchronisées depuis Notion s'afficheront ici.`
              : noMatchMessage(category)}
          </p>
        )}
      </div>
    </section>
  )
}
