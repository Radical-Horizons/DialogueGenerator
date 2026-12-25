/**
 * Tokens de la refonte UI (2026) — page de génération, listes, éditeur de graphe.
 * Palette de base inchangée (`theme.ts`) ; ce module ajoute les valeurs propres au
 * traitement "filets + colonne de lecture" sans toucher aux écrans non redessinés.
 *
 * Les valeurs et leur raison d'être sont dans `tokenValues.ts`. Ce qui change d'un thème à
 * l'autre (couleurs, ombre) se lit ici en `var(--dg-…)` : là où la valeur sort du CSS,
 * passer par `resolveToken`. Espacements, rayons, largeurs, glyphes et polices restent des
 * littéraux, qui servent aux calculs.
 *
 * Réf. design : handoff `Refonte UI DialogueGenerator` (écrans 1c, 2a–2e).
 */
import type { CSSProperties } from 'react'
import { tokenRef, tokenRefs } from './publishTokens'
import { nightTokens } from './tokenValues'

export const redesignAccent = tokenRefs('accent', nightTokens.accent)
export const redesignFocus = tokenRefs('focus', nightTokens.focus)
export const redesignHairline = tokenRefs('hairline', nightTokens.hairline)
export const redesignSurface = tokenRefs('surface', nightTokens.surface)
export const redesignControl = tokenRefs('control', nightTokens.control)
export const redesignNodeBorder = tokenRefs('nodeBorder', nightTokens.nodeBorder)
export const redesignNodeShadow = tokenRef('nodeShadow')
export const redesignText = tokenRefs('text', nightTokens.text)
export const redesignGraphEdge = tokenRefs('graphEdge', nightTokens.graphEdge)
export const redesignPalette = tokenRefs('palette', nightTokens.palette)
export const redesignSpeaker = tokenRefs('speaker', nightTokens.speaker)
export const redesignAmbiance = tokenRefs('ambiance', nightTokens.ambiance)
export const redesignState = tokenRefs('state', nightTokens.state)
export const redesignGenerated = tokenRefs('generated', nightTokens.generated)
export const redesignOutcome = tokenRefs('outcome', nightTokens.outcome)
export const redesignCategory = tokenRefs('category', nightTokens.category)
export const redesignShadow = tokenRefs('shadow', nightTokens.shadow)
export const redesignBackdrop = tokenRefs('backdrop', nightTokens.backdrop)

export const redesignSpacing = nightTokens.spacing
export const redesignRadius = nightTokens.radius
export const redesignDisclosureArrow = nightTokens.disclosureArrow
export const redesignFont = nightTokens.font
/** Étiquette capitale mono (compteurs, statuts, ids) — jamais de chiffre en sans-serif. */
export const redesignMonoLabelStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
}
