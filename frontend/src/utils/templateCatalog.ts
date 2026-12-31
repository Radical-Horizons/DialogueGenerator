/**
 * Le catalogue de templates : une liste, deux statuts.
 *
 * Un template est un template. Presets et fiches livrées avec l'application ont
 * convergé côté serveur (`TemplateConvergenceService`), il n'y a donc plus qu'un objet
 * réutilisable — et plus rien qui soit affiché sans pouvoir être modifié.
 *
 * La seule chose qui qualifie un template est son **statut** : partagé (toute l'équipe
 * le voit) ou privé (brouillon de son auteur). Ce que je peux en faire se voit aux
 * boutons de son détail, pas dans une pastille de plus.
 */
import type { Template } from '../types/template'
import { foldSearchQuery, foldSearchText } from './paletteSearch'
import { snapshotContextTokens, templateCategoryKey } from './templateGroups'

/** Le seul statut d'un template. */
export type TemplateVisibility = 'shared' | 'private'

/** Un élément de la liste. */
export interface CatalogueItem {
  key: string
  id: string
  name: string
  description: string
  category: string
  visibility: TemplateVisibility
  /** Ce que lit l'utilisateur : « partagé » ou « privé ». */
  badge: string
  /** L'objet d'origine, pour son détail et ses actions. */
  template: Template
}

/** Critères de restriction de la liste. */
export interface CatalogueFilter {
  /** Mots cherchés dans le nom, la description, la catégorie et le contexte GDD. */
  query?: string
  /** `'tous'` ou l'un des deux statuts. */
  visibility?: 'tous' | TemplateVisibility
}

function badgeFor(visibility: TemplateVisibility): string {
  return visibility === 'private' ? 'privé' : 'partagé'
}

/**
 * Construit la liste affichable.
 *
 * **Rien n'est écarté ici.** Seul un filtre demandé par l'utilisateur retire des
 * éléments — c'est la règle qui manquait, et qui rendait invisibles les templates
 * partagés par un collègue.
 *
 * @param templates Templates déjà filtrés par l'ACL côté serveur.
 */
export function buildTemplateCatalog(templates: Template[]): CatalogueItem[] {
  return templates.map((template) => {
    const visibility: TemplateVisibility =
      template.visibility === 'private' ? 'private' : 'shared'
    return {
      key: template.id,
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      visibility,
      badge: badgeFor(visibility),
      template,
    }
  })
}

/** Dernière modification, au format ISO ; absente des très anciens fichiers. */
export function templateModifiedAt(template: Template): string | undefined {
  return template.history?.at(-1)?.at ?? template.metadata?.modified ?? template.metadata?.created
}

/** Texte où cherche le champ de recherche. L'espace double sépare les morceaux. */
function searchableText(item: CatalogueItem): string {
  return foldSearchText(
    [
      item.name,
      item.description,
      templateCategoryKey(item.template),
      ...snapshotContextTokens(item.template),
    ].join('  '),
  )
}

/**
 * Restreint la liste aux éléments correspondant aux critères.
 *
 * Chaque mot doit se trouver quelque part, sans casse ni accents : « salut forge » trouve le
 * template « Salutation » qui se passe à la forge. Un critère vide ne filtre rien.
 */
export function filterCatalog(items: CatalogueItem[], filtre: CatalogueFilter): CatalogueItem[] {
  const words = foldSearchQuery(filtre.query ?? '').split(' ').filter(Boolean)
  const visibility = filtre.visibility ?? 'tous'

  return items.filter((item) => {
    if (visibility !== 'tous' && item.visibility !== visibility) return false
    if (words.length === 0) return true
    const text = searchableText(item)
    return words.every((word) => text.includes(word))
  })
}
