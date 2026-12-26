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

export const VISIBILITY_LABELS: Record<CatalogueFilters['visibility'], string> = {
  tous: 'Tous',
  shared: 'Partagés',
  private: 'Privés',
};

/** Filtres du catalogue (combinés en ET) et liste qui en reste, groupée par catégorie. */
export function useCatalogueFilters(templates: Template[]) {
  const [filters, setFilters] = useState<CatalogueFilters>({
    name: '',
    category: '',
    context: '',
    visibility: 'tous',
  });

  const groups = useMemo(() => {
    const byCategory = new Map<string, CatalogueItem[]>();
    for (const item of filterCatalog(buildTemplateCatalog(templates), filters)) {
      const category = templateCategoryKey(item.template);
      byCategory.set(category, [...(byCategory.get(category) ?? []), item]);
    }
    return Array.from(byCategory.entries());
  }, [templates, filters]);

  const categoryOptions = useMemo(
    () => Array.from(new Set(templates.map(templateCategoryKey))),
    [templates],
  );

  return {
    filters,
    changeFilter: (change: Partial<CatalogueFilters>) =>
      setFilters((current) => ({ ...current, ...change })),
    /** Un template renommé resterait introuvable sous le filtre qui l'avait trouvé ; le statut, lui, reste. */
    clearTextFilters: () =>
      setFilters((current) => ({ ...current, name: '', category: '', context: '' })),
    groups,
    categoryOptions,
  };
}
