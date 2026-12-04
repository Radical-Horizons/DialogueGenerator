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
