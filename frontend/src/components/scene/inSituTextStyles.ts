/** Typographie des textes écrits sur place, par variante : la même boîte en lecture et en écriture. */
import type { CSSProperties } from 'react'
import { redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'

/**
 * `card` / `script` : réplique (carte : serif 16 px ; bloc : serif 19 px, 1,6).
 * `choiceCard` / `choiceScript` : réponse (carte : sans 13,5 px, 1,5 ; bloc : sans 15 px, 1,55).
 * `cardTech` / `choiceCardTech` : carte en lentille Technique (story 20.9 lot B, board `Graphe`) ;
 * réplique en sans 12,5 px sur 2 lignes, réponse en sans 13 px sur une ligne, sans mise en forme.
 */
export type InSituTextVariant = 'card' | 'script' | 'choiceCard' | 'choiceScript' | 'cardTech' | 'choiceCardTech'

// Board `Carte` : même boîte en lecture et en écriture, le texte ne bouge pas en entrant.
const lineBoxStyle: CSSProperties = {
  display: 'block',
  width: 'calc(100% + 12px)',
  boxSizing: 'border-box',
  margin: '-4px -6px 0',
  padding: '8px 9px 9px',
  borderRadius: redesignRadius.control,
  fontFamily: redesignFont.serif,
  fontSize: '16px',
  lineHeight: 1.42,
  color: redesignText.dialogue,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
}

// Réponse : la marge négative compense le padding, le texte reste à sa place de lecture. La
// couleur vient de l'hôte (réponse suivie du Script plus claire).
const choiceBoxStyle: CSSProperties = {
  ...lineBoxStyle,
  margin: '-3px -6px',
  padding: '3px 6px',
  fontFamily: redesignFont.sans,
  color: 'inherit',
}

export const variantStyle: Record<InSituTextVariant, CSSProperties> = {
  card: lineBoxStyle,
  // Bloc de script (board `Main`) : même corps que sa lecture ; taille et interligne de
  // l'apparence (story 20.16), 19 px et 1,6 par défaut.
  script: { ...lineBoxStyle, fontSize: 'var(--dg-reading-size, 19px)', lineHeight: 'var(--dg-reading-line, 1.6)' },
  choiceCard: { ...choiceBoxStyle, fontSize: '13.5px', lineHeight: 1.5 },
  choiceScript: { ...choiceBoxStyle, fontSize: '15px', lineHeight: 1.55 },
  cardTech: { ...choiceBoxStyle, fontSize: '12.5px', lineHeight: '19px', color: redesignText.muted },
  choiceCardTech: { ...choiceBoxStyle, fontSize: '13px', lineHeight: 1.5 },
}

/**
 * Lentille Technique : la lecture, d'un seul tenant, s'arrête à ce nombre de lignes (ellipse) ; le
 * champ monté pour écrire montre tout le texte.
 */
export const READ_LINE_CLAMP: Partial<Record<InSituTextVariant, number>> = { cardTech: 2, choiceCardTech: 1 }

export const clampStyle = (lines: number): CSSProperties => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  // Longhands : le raccourci `overflow`, retiré au retour en TEXTE, effacerait l'`overflowY` du cadre.
  overflowX: 'hidden',
  overflowY: 'hidden',
  whiteSpace: 'normal',
})

/** Didascalies du bloc de script en lecture : sans-serif, 15 px à la taille par défaut (story 20.16). */
export const scriptNarrationStyle: CSSProperties = {
  margin: '3px 0',
  fontFamily: redesignFont.sans,
  fontSize: 'var(--dg-reading-direction-size, 15px)',
}

export const hintStyle: CSSProperties = {
  display: 'block',
  marginTop: 9,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  color: redesignText.muted,
}

export const emptyStyle: CSSProperties = { fontStyle: 'italic', color: redesignText.muted }

/** Champ ouvert au doigt : l'aide et « Terminé » sur une rangée (story 20.18 lot B). */
export const touchHintRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 9,
  marginTop: 9,
}
