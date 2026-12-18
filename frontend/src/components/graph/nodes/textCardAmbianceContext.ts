/**
 * Table des visages des locuteurs pour le médaillon des cartes (story 20.20 lot C), posée par
 * `TextCardAmbianceProvider` (`textCardAmbiance.tsx`).
 */
import { createContext } from 'react'

export interface TextCardSpeakerFace {
  entryId: string | null
  initials: string
  background: string
  color: string
}

export interface TextCardAmbiance {
  /** Faux en Aucune et hors scène : aucun médaillon. */
  shown: boolean
  /** Pleine : le portrait remplace la pastille quand la fiche en a un. */
  portraits: boolean
  speakers: ReadonlyMap<string, TextCardSpeakerFace>
}

export const NO_TEXT_CARD_AMBIANCE: TextCardAmbiance = { shown: false, portraits: false, speakers: new Map() }

export const TextCardAmbianceContext = createContext<TextCardAmbiance>(NO_TEXT_CARD_AMBIANCE)
