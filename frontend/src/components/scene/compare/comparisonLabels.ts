/** Libellés de « Comparer deux répliques » (story 12.2, board `Comparer`). */
import type { FormOnlyDifference } from '../../../utils/replyComparison'

export const COMPARISON_LABELS = {
  /** Barre de sélection du Graphe, exactement deux répliques. */
  compare: 'Comparer',
  /** Menu d'une carte, bloc du Script, palette. */
  compareWith: 'Comparer avec…',
  title: 'Comparer deux répliques',
  pickerTitle: 'Comparer avec une autre réplique',
  same: 'IDENTIQUE',
  different: 'DIFFÉRENT',
  summary: (different: number, total: number) =>
    different === 0
      ? 'MÊME CONTENU'
      : `${different} ${different > 1 ? 'LIGNES DIFFÉRENTES' : 'LIGNE DIFFÉRENTE'} SUR ${total}`,
  sameContent: 'Même contenu : locuteur, titre, texte, réponses et mécaniques sont identiques.',
  form: { spaces: 'ESPACES', asterisks: 'ASTÉRISQUES' } satisfies Record<FormOnlyDifference, string>,
  onlyHere: 'SEULEMENT ICI',
  noChoice: (label: string) => `Pas de ${label.toLowerCase()}`,
  emptySpeaker: 'SANS LOCUTEUR',
  emptyLine: 'Réplique vide',
  emptyChoice: 'Réponse vide',
  goTo: 'aller à ›',
  goToLabel: (title: string) => `Aller à « ${title} »`,
  search: 'Chercher une réplique par titre, locuteur ou texte',
  searchPlaceholder: 'Titre, locuteur ou texte',
  list: 'Répliques de la scène',
  noMatch: (query: string) => `Aucune autre réplique ne contient « ${query} ».`,
  alone: 'La scène n’a pas d’autre réplique.',
  count: (found: number, total: number, searching: boolean) =>
    `${searching ? `${found} SUR ` : ''}${total} ${total > 1 ? 'RÉPLIQUES' : 'RÉPLIQUE'}`,
  closedByRemoval: 'Comparaison fermée : une des deux répliques n’existe plus.',
} as const
