import { useMemo, useState } from 'react';
import type { Template } from '../../../types/template';
import {
  buildTemplateCatalog,
  filterCatalog,
  type CatalogueFilter,
  type CatalogueItem,
} from '../../../utils/templateCatalog';
import { templateCategoryKey } from '../../../utils/templateGroups';

export type CatalogueFilters = Required<CatalogueFilter>;
export type CatalogueCounts = Record<CatalogueFilters['visibility'], number>;

const NO_FILTER: CatalogueFilters = { query: '', visibility: 'tous' };

const byLabel = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' });

/**
 * Recherche et statut du catalogue, et liste qui en reste : catégories et noms par ordre alphabétique.
 * `keptId` : template ouvert sous sa ligne ; son statut changé, il garde sa ligne, sinon son détail
 * disparaîtrait avec elle.
 */
export function useCatalogueFilters(templates: Template[], keptId: string | null = null) {
  const [filters, setFilters] = useState<CatalogueFilters>(NO_FILTER);
  const items = useMemo(() => buildTemplateCatalog(templates), [templates]);

  const groups = useMemo(() => {
    const byCategory = new Map<string, CatalogueItem[]>();
    const { query, visibility } = filters;
    for (const item of filterCatalog(items, { query })) {
      if (visibility !== 'tous' && item.visibility !== visibility && item.id !== keptId) continue;
      const category = templateCategoryKey(item.template);
      byCategory.set(category, [...(byCategory.get(category) ?? []), item]);
    }
    return Array.from(byCategory.entries())
      .map(([category, group]) => [category, group.sort((a, b) => byLabel(a.name, b.name))] as const)
      .sort(([a], [b]) => byLabel(a, b));
  }, [items, filters, keptId]);

  const counts = useMemo<CatalogueCounts>(() => {
    const own = items.filter((item) => item.visibility === 'private').length;
    return { tous: items.length, shared: items.length - own, private: own };
  }, [items]);

  return {
    filters,
    changeFilter: (change: Partial<CatalogueFilters>) =>
      setFilters((current) => ({ ...current, ...change })),
    /** Un template renommé resterait introuvable sous la recherche qui l'avait trouvé ; le statut, lui, reste. */
    clearQuery: () => setFilters((current) => ({ ...current, query: '' })),
    clearFilters: () => setFilters(NO_FILTER),
    groups,
    counts,
  };
}
