import type { CSSProperties } from 'react';
import { redesignText } from '../../../theme/redesignTokens';
import type { CatalogueFilters } from './useCatalogueFilters';

const AMONG: Record<CatalogueFilters['visibility'], string> = {
  tous: '',
  shared: ' partagé',
  private: ' privé',
};

/** Liste vidée par les filtres : ce qui était cherché, et de quoi tout revoir. */
export function CatalogueNoMatch({
  filters,
  buttonStyle,
  onClear,
}: {
  filters: CatalogueFilters;
  buttonStyle: CSSProperties;
  onClear: () => void;
}) {
  const query = filters.query.trim();
  return (
    <div
      data-testid="template-catalog-no-match"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 9, padding: 14 }}
    >
      <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary, overflowWrap: 'anywhere' }}>
        Aucun template{AMONG[filters.visibility]}
        {query && ` pour « ${query} »`}.
      </p>
      <button type="button" data-testid="template-filters-clear" onClick={onClear} style={buttonStyle}>
        Tout afficher
      </button>
    </div>
  );
}
