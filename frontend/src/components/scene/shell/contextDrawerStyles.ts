/**
 * Valeurs du board `Contexte` (tiroir de génération, story 20.25), relevées dans ses `style`.
 */
import type { CSSProperties } from 'react'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignShadow,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'

export const CONTEXT_DRAWER_ID = 'contexte'
export const CONTEXT_DRAWER_WIDTH = 380

/** Étiquette de catégorie d'une fiche. */
export const CATEGORY_TAGS: Record<string, string> = {
  characters: 'PERSONNAGES',
  locations: 'LIEUX',
  items: 'OBJETS',
  species: 'ESPÈCES',
  communities: 'COMMUNAUTÉS',
  quests: 'QUÊTES',
  dialogues_examples: 'DIALOGUES',
  narrative_structures: 'STRUCTURES',
  chapters: 'CHAPITRES',
  scenes: 'SCÈNES',
  flags: 'FLAGS',
  game_design: 'RÈGLES DU JEU',
  core_system: 'RÈGLES DU JEU',
  game_systems: 'RÈGLES DU JEU',
}

/** Rampe de la barre de répartition, une teinte par section dans l'ordre du board. */
export const SECTION_RAMP = [
  redesignAccent.ramp1,
  redesignAccent.ramp2,
  redesignAccent.ramp3,
  redesignAccent.ramp4,
  redesignAccent.ramp5,
] as const

export const DRAWER_SHADOW = `-24px 0 48px ${redesignShadow.a45}, -1px 0 0 ${redesignShadow.a30}`

export const monoCaps = (fontSize = 10, letterSpacing = '0.1em', color: string = redesignText.muted): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: `${fontSize}px`,
  letterSpacing,
  color,
  whiteSpace: 'nowrap',
})

/** Lien d'action du board (`.lk`). */
export const drawerLinkStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.sans,
  fontSize: '12px',
  color: redesignText.secondary,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Sélecteur du board (`.sel`), en `<select>` natif. */
export function drawerSelectStyle(height: number, mono: boolean): CSSProperties {
  return {
    height,
    boxSizing: 'border-box',
    padding: '0 9px',
    borderRadius: redesignRadius.control,
    border: `1px solid ${redesignControl.border}`,
    background: redesignSurface.panel,
    color: redesignText.strong,
    fontFamily: mono ? redesignFont.mono : redesignFont.sans,
    fontSize: mono ? '10px' : '12.5px',
    letterSpacing: mono ? '0.08em' : undefined,
    cursor: 'pointer',
  }
}

export const sectionStyle: CSSProperties = {
  padding: '9px 0 0',
  marginTop: 9,
  borderTop: `1px solid ${redesignHairline.standard}`,
}

export const descStyle: CSSProperties = {
  margin: '3px 0 0 17px',
  fontSize: '12.5px',
  lineHeight: 1.45,
  color: redesignText.secondary,
}

/** Ligne d'une fiche ou d'une étape : nom, mode et gestes, tokens. */
export const itemRowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto 52px',
  columnGap: 9,
  alignItems: 'center',
  minHeight: 25,
  paddingLeft: 17,
}

/** Phrase sous une ligne, alignée sur le nom. */
export const itemNoteStyle: CSSProperties = {
  gridColumn: '1 / -1',
  margin: '-2px 0 5px 25px',
  fontSize: '12px',
  lineHeight: 1.45,
  color: redesignText.secondary,
}

/** « 12 500 » : espace fine des milliers, chiffres en mono chez l'appelant. */
export function formatTokens(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
}

/** Total arrondi à la centaine au-delà de mille, comme la barre d'état. */
export function formatTotalTokens(value: number): string {
  return formatTokens(value >= 1000 ? Math.round(value / 100) * 100 : value)
}

export function formatEuros(value: number): string {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
