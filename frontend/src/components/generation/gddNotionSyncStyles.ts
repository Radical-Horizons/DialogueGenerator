/**
 * Styles et formatteurs partagés par le panneau de sync GDD et ses modales.
 */
import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { redesignRadius, redesignText } from '../../theme/redesignTokens'

export function formatArchiveLabel(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) {
      return iso
    }
    return d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
  } catch {
    return iso
  }
}

export function formatArchiveSizeBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) {
    return '—'
  }
  if (n === 0) {
    return '0 o'
  }
  const units = ['o', 'Ko', 'Mo', 'Go'] as const
  let i = 0
  let x = n
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024
    i += 1
  }
  const rounded = i === 0 || x >= 10 ? Math.round(x) : Math.round(x * 10) / 10
  return `${rounded} ${units[i]}`
}

/** Nom lisible d'une base ou d'une page : son fichier local, sans l'extension. */
export function sourceLabel(categoryFile: string): string {
  return categoryFile.replace(/\.json$/i, '')
}

/** Bloc du panneau (export, résumé, paramètres, sauvegardes). */
export const blockStyle: CSSProperties = {
  marginBottom: '1rem',
  padding: '0.75rem',
  borderRadius: '6px',
  border: `1px solid ${theme.border.primary}`,
  backgroundColor: theme.background.panel,
}

export const labelStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.35rem',
  color: theme.text.secondary,
  fontSize: '0.88rem',
}

export const inputStyle: CSSProperties = {
  padding: '0.45rem 0.6rem',
  borderRadius: `${redesignRadius.control}px`,
  border: `1px solid ${theme.input.border}`,
  backgroundColor: theme.input.background,
  color: theme.text.primary,
}

/** Dimensions d'un bouton de la sync ; le bouton plein d'une modale (« Restaurer ») y ajoute `dg-btn-primary`. */
export const buttonBox: CSSProperties = { padding: '0.5rem 1rem', borderRadius: `${redesignRadius.control}px` }

/**
 * Le panneau vit dans la modale Options, dont le seul bouton plein est « Appliquer » : ses
 * actions restent secondaires — contour, fond transparent.
 */
export function buttonStyle(disabled: boolean): CSSProperties {
  return {
    ...buttonBox,
    border: `1px solid ${theme.button.default.border}`,
    backgroundColor: theme.button.default.background,
    color: redesignText.body,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
    fontWeight: 500,
  }
}
