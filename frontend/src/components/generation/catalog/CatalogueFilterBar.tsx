import { TOUCH_TARGET_MIN_PX } from '../../../constants';
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens';
import type { CatalogueCounts, CatalogueFilters } from './useCatalogueFilters';

const STATUSES: readonly [CatalogueFilters['visibility'], string][] = [
  ['tous', 'TOUS'],
  ['shared', 'PARTAGÉS'],
  ['private', 'PRIVÉS'],
];

/** Un champ (nom, description, catégorie, personnage, lieu, fiche liée) et trois puces de statut. */
export function CatalogueFilterBar({
  filters,
  counts,
  onChange,
  touch,
}: {
  filters: CatalogueFilters;
  counts: CatalogueCounts;
  onChange: (change: Partial<CatalogueFilters>) => void;
  touch: boolean;
}) {
  return (
    <>
      <label style={{ position: 'relative', display: 'flex', alignItems: 'center', margin: 0, flex: '1 1 200px', maxWidth: touch ? undefined : 400 }}>
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          Filtrer les templates
        </span>
        <svg
          aria-hidden="true"
          width="13"
          height="13"
          viewBox="0 0 13 13"
          style={{ position: 'absolute', left: 10, top: '50%', marginTop: -6.5, pointerEvents: 'none' }}
        >
          <circle cx="5.5" cy="5.5" r="4.25" fill="none" stroke={redesignText.muted} strokeWidth="1.3" />
          <line x1="8.7" y1="8.7" x2="12" y2="12" stroke={redesignText.muted} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          data-testid="template-filter-query"
          value={filters.query}
          onChange={(event) => onChange({ query: event.target.value })}
          placeholder="Nom, personnage, lieu…"
          spellCheck={false}
          className="dg-search-field"
          style={{
            width: '100%',
            height: touch ? TOUCH_TARGET_MIN_PX : 32,
            boxSizing: 'border-box',
            padding: '0 9px 0 30px',
            borderRadius: redesignRadius.control,
            background: redesignSurface.panel,
            color: redesignText.strong,
            fontFamily: 'inherit',
            // 16 px : sous iOS, un champ plus petit fait zoomer la page.
            fontSize: touch ? '16px' : '12.5px',
          }}
        />
      </label>
      <div role="group" aria-label="Statut" style={{ display: 'flex', gap: 5 }}>
        {STATUSES.map(([value, label]) => {
          const on = filters.visibility === value;
          return (
            <button
              key={value}
              type="button"
              data-testid={`template-filter-${value}`}
              aria-pressed={on}
              onClick={() => onChange({ visibility: value })}
              style={{
                height: touch ? TOUCH_TARGET_MIN_PX : 26,
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '0 9px',
                borderRadius: redesignRadius.chip,
                border: `1px solid ${on ? redesignAccent.base : redesignHairline.chip}`,
                background: on ? redesignAccent.selectedBg : 'transparent',
                color: on ? redesignText.strong : redesignText.secondary,
                fontFamily: redesignFont.mono,
                fontSize: '10px',
                letterSpacing: '0.06em',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {label}{' '}
              <span style={{ color: on ? redesignAccent.text : redesignText.label }}>{counts[value]}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
