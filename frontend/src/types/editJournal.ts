/**
 * Journal d'édition d'un dialogue (story 20.17, architecture A12) : ce qui n'est pas du dialogue
 * Unity — versions d'une réplique, options d'une réplique générée, provenance « généré », notes de
 * relecture écartées. Artefact serveur à côté du layout (`GET/PUT /documents/{id}/journal`), à sa
 * propre révision, jamais lu par l'export.
 */
import type { GeneratedProvenance, ReplyOption, ReplySource } from '../store/writeSlot/model'

/** `originale` : texte qu'avait la réplique avant sa première version au journal. */
export type JournalVersionKind = 'generee' | 'retouchee' | 'regeneree' | 'restauree' | 'originale'

export interface JournalVersion {
  id: string
  /** Heure ISO de la version. */
  at: string
  by: 'llm' | 'auteur'
  kind: JournalVersionKind
  /** Modèle de la génération (`api_identifier`). */
  model?: string
  /** Consigne de la génération, si l'auteur en a écrit une. */
  instruction?: string
  /** Intention déclarée par le modèle à la génération (story 20.23) ; jamais exportée. */
  intention?: string
  /** Rang (à partir de 1) de l'option affichée, et leur nombre. */
  optionRank?: number
  optionCount?: number
  /** Retouche faite par une réécriture CTRL+K acceptée. */
  rewrite?: true
  /** Restaurée : heure ISO de la version d'où vient le texte. */
  restoredFrom?: string
  text: string
  /** Reprise de `regenerationHistory` : heure et consigne seulement, texte non conservé. */
  legacy?: true
}

/** Version résumée au-delà des 20 dernières : son heure et son texte. */
export interface JournalSummarizedVersion {
  at: string
  text: string
}

/** Options d'une réplique générée, telles que `writeSlotStore` les tient. */
export interface JournalVariants {
  source: ReplySource
  options: ReplyOption[]
  shown: number
}

/** Note de relecture écartée par « ignorer » : elle ne revient pas tant que le passage est le même. */
export interface JournalDismissed {
  rule: string
  nodeId: string
  field: 'line' | 'choice'
  choiceId: string | null
  /** Passage cité par la note. */
  span: string
}

export interface EditJournalEntry {
  versions?: JournalVersion[]
  summarized?: JournalSummarizedVersion[]
  variants?: JournalVariants
  provenance?: GeneratedProvenance
  dismissed?: JournalDismissed[]
}

export interface EditJournal {
  entries: Record<string, EditJournalEntry>
}

export interface EditJournalGetResponse {
  journal: EditJournal
  revision: number
  /** Révision posée quand la scène est revenue d'une sauvegarde. */
  recoveredRevision?: number | null
}

export interface PutEditJournalRequest {
  journal: EditJournal
  revision: number
}

export interface PutEditJournalResponse {
  revision: number
}
