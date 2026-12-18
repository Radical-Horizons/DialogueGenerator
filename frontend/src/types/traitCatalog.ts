/** Trait du catalogue Unity (`GET /api/v1/mechanics/systems/trait-catalog`, story 20.19). */
export interface TraitCatalogEntry {
  /** Libellé du CSV : ce qui s'écrit dans le document. */
  label: string
  /** Autres formes de genre reconnues à la saisie, écrites sous `label`. */
  aliases: string[]
  axis: string
  sphere: string
  pole: 'positive' | 'negative'
}

export interface TraitCatalog {
  traits: TraitCatalogEntry[]
}
