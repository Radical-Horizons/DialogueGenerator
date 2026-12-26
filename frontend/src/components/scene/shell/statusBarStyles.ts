/**
 * Styles et libellés partagés de la barre d'état d'une scène (boards `Main`, `Problemes`).
 */
import type { CSSProperties } from 'react'
import { theme } from '../../../theme'
import { redesignFont, redesignRadius, redesignShadow, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'

/** Ombre du popover du board `Problemes`. */
export const STATUS_POPOVER_SHADOW = `0 18px 48px ${redesignShadow.a50}, 0 2px 6px ${redesignShadow.a30}`

/** Couleurs d'état des boards (erreur, en attente, validé). */
export const statusColors = {
  error: theme.state.error.color,
  pending: theme.state.pending.border,
  ok: theme.state.accepted.border,
} as const

/** Bouton de barre : sans bordure ni fond, il hérite de la police mono de la barre. */
export const statusBarButtonStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  font: 'inherit',
  letterSpacing: 'inherit',
  color: redesignText.muted,
  cursor: 'pointer',
}

/**
 * Bouton de segment (santé, contexte, modèle, lot, « ? ») : 20 px dans la barre de 28 px, toute la
 * barre de 44 px au doigt. À la souris, le fond déborde de 9 px pour que les libellés gardent
 * l'écart de la barre ; au doigt, deux cibles ne se chevauchent pas.
 */
export const statusSegmentStyle = (open: boolean, touch: boolean): CSSProperties => ({
  ...statusBarButtonStyle,
  height: touch ? SCENE_TOUCH_TARGET_PX : 20,
  minWidth: touch ? SCENE_TOUCH_TARGET_PX : undefined,
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  margin: touch ? 0 : '0 -9px',
  padding: '0 9px',
  borderRadius: redesignRadius.control,
  background: open ? redesignSurface.nodeHeader : 'transparent',
  whiteSpace: 'nowrap',
})

/** Lien d'action du popover (« aller à », « ÉCHAP »). */
export const popoverLinkStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.sans,
  fontSize: '12px',
  color: redesignText.secondary,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** « ≈ 12 500 TOKENS / RÉPLIQUE » : arrondi à la centaine au-delà de mille. */
export function formatTokensPerReply(tokens: number): string {
  const rounded = tokens >= 1000 ? Math.round(tokens / 100) * 100 : tokens
  return `≈ ${rounded.toLocaleString('fr-FR')} TOKENS / RÉPLIQUE`
}

export function formatContextFiches(count: number): string {
  return `CONTEXTE · ${count.toLocaleString('fr-FR')} FICHE${count > 1 ? 'S' : ''}`
}
