/** Contrats de l'écran « Fiches du GDD » (story 20.25, lot B) — miroir de `api/schemas/gdd_fiches.py`. */

export type GddFicheRole = 'PNJ' | 'PJ' | 'LIEU' | 'FICHE LIÉE'

export interface GddFicheUse {
  scene_id: string
  title: string
  role: GddFicheRole
  reply_count: number
}

export interface GddFicheSummary {
  /** `notion_page_id`. */
  id: string
  name: string
  type: string
  epithet: string
  occupation: string
  notion_state: string
  notion_modified_at: string | null
  /** Date d'écriture du fichier de la fiche (dernière synchro). */
  synced_at: string | null
  uses: GddFicheUse[]
}

export interface GddFicheCategory {
  /** Dossier de `data/GDD_categories` (`personnages`, `lieux`…). */
  key: string
  label: string
  singular: string
  /** Fichier de catégorie passé à `sync-entity`. */
  category_file: string
  count: number
  fiches: GddFicheSummary[]
}

export interface GddFichesListResponse {
  total: number
  categories: GddFicheCategory[]
}

export interface GddFicheFact {
  label: string
  value: string
}

export interface GddFicheSection {
  title: string
  text: string
}

export interface GddFicheDetail extends GddFicheSummary {
  category: string
  category_file: string
  aliases: string
  facts: GddFicheFact[]
  sections: GddFicheSection[]
}

export interface GddSyncEntityResponse {
  success: boolean
  message: string
  query_name: string
  resolved_name?: string | null
  notion_page_id?: string | null
}

/** Une fiche trouvée par la palette CTRL+K (story 20.25, lot C). */
export interface GddFicheSearchHit {
  id: string
  /** Dossier de `data/GDD_categories`. */
  category: string
  category_label: string
  name: string
  /** Épithète si le nom correspond, sinon extrait centré sur la correspondance. */
  excerpt: string
  hits: number
  in_name: boolean
}

export interface GddFichesSearchResponse {
  query: string
  /** Fiches trouvées, avant la limite. */
  total: number
  results: GddFicheSearchHit[]
}

/** Un axe de caractère d'un personnage (vue Jouer, story 20.24 lot B). */
export interface GddTraitAxis {
  /** « Empathique ↔ Insensible ». */
  axis: string
  /** Pôle à +100. */
  positive: string
  /** Pôle à −100. */
  negative: string
  /** De −100 (pôle négatif) à +100 (pôle positif). */
  value: number
}

export interface GddTraitAxesResponse {
  entryId: string
  axes: GddTraitAxis[]
}
