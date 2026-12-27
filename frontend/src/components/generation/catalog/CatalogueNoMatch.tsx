import { theme } from '../../../theme';
import { useCatalogChrome } from './catalogChrome';
import { VISIBILITY_LABELS, type CatalogueFilters } from './useCatalogueFilters';

function describeFilters({ visibility, name, category, context }: CatalogueFilters): string {
  const parts = [
    visibility !== 'tous' && `statut « ${VISIBILITY_LABELS[visibility]} »`,
    name.trim() && `nom « ${name.trim()} »`,
    category.trim() && `catégorie « ${category.trim()} »`,
    context.trim() && `contexte « ${context.trim()} »`,
  ].filter(Boolean);
  return `Filtres : ${parts.join(' · ')}`;
}

/** Liste vidée par les filtres : ils sont rappelés, puisqu'au téléphone leur tiroir est refermé. */
export function CatalogueNoMatch({ filters }: { filters: CatalogueFilters }) {
  const { labelStyle } = useCatalogChrome();
  return (
    <>
      <div data-testid="template-catalog-no-match" style={{ color: theme.text.secondary }}>
        Aucun résultat
      </div>
      <div data-testid="template-catalog-active-filters" style={{ ...labelStyle, marginTop: '0.35rem' }}>
        {describeFilters(filters)}
      </div>
    </>
  );
}
