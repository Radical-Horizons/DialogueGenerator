import type { CSSProperties, ReactNode } from 'react';
import { TOUCH_TARGET_MIN_PX } from '../../../constants';
import { theme } from '../../../theme';
import { redesignRadius } from '../../../theme/redesignTokens';
import { useCatalogChrome } from './catalogChrome';
import type { CatalogueFilters } from './useCatalogueFilters';

const VISIBILITY_OPTIONS: Array<{ value: CatalogueFilters['visibility']; label: string }> = [
  { value: 'tous', label: 'Tous' },
  { value: 'shared', label: 'Partagés' },
  { value: 'private', label: 'Privés' },
];

/** Statut, nom, catégorie et contexte ; en colonne au téléphone. */
export function CatalogueFilterFields({
  filters,
  onChange,
  categoryOptions,
}: {
  filters: CatalogueFilters;
  onChange: (change: Partial<CatalogueFilters>) => void;
  categoryOptions: string[];
}) {
  const { isNarrow, chrome, gap, labelStyle } = useCatalogChrome();
  const fieldStyle: CSSProperties = {
    width: '100%',
    minHeight: TOUCH_TARGET_MIN_PX,
    boxSizing: 'border-box',
    padding: chrome.selectTriggerPadding,
    backgroundColor: theme.background.secondary,
    border: `1px solid ${theme.input.border}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.text.primary,
    fontSize: `${chrome.buttonFontRem}rem`,
    marginTop: '0.25rem',
  };
  const labelled = (label: string, field: ReactNode) => (
    <label style={{ flex: '1 1 9rem', minWidth: isNarrow ? 0 : '9rem', ...labelStyle }}>
      {label}
      {field}
    </label>
  );

  return (
    <div
      data-testid="mes-templates-filters"
      style={{
        display: 'flex',
        flexDirection: isNarrow ? 'column' : 'row',
        flexWrap: isNarrow ? 'nowrap' : 'wrap',
        gap,
        marginBottom: isNarrow ? 0 : gap,
        padding: isNarrow ? chrome.cardPadding : undefined,
      }}
    >
      {labelled(
        'Statut',
        <select
          data-testid="template-filter-visibility"
          value={filters.visibility}
          onChange={(event) => onChange({ visibility: event.target.value as CatalogueFilters['visibility'] })}
          aria-label="Filtrer par statut"
          style={fieldStyle}
        >
          {VISIBILITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>,
      )}
      {labelled(
        'Nom',
        <input
          data-testid="template-filter-name"
          type="search"
          value={filters.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder="Filtrer par nom"
          aria-label="Filtrer par nom"
          style={fieldStyle}
        />,
      )}
      {labelled(
        'Catégorie',
        <>
          <input
            data-testid="template-filter-category"
            type="search"
            list="template-filter-category-options"
            value={filters.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="Filtrer par catégorie"
            aria-label="Filtrer par catégorie"
            style={fieldStyle}
          />
          <datalist id="template-filter-category-options">
            {categoryOptions.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </>,
      )}
      {labelled(
        'Contexte',
        <input
          data-testid="template-filter-context"
          type="search"
          value={filters.context}
          onChange={(event) => onChange({ context: event.target.value })}
          placeholder="Filtrer par contexte GDD"
          aria-label="Filtrer par contexte"
          style={fieldStyle}
        />,
      )}
    </div>
  );
}
