/**
 * Contraste WCAG entre deux couleurs du thème, transparences composées. Sert aux tests des tokens
 * (`paperContrast`, `nightContrast`, `highContrast`, `focusToken`).
 */
import type { ThemeTokens } from './tokenValues'

type Rgba = [number, number, number, number]
type Rgb = [number, number, number]

/** WCAG 1.4.3 et 1.4.11 : texte courant, trait porteur de sens. */
export const TEXT_MIN = 4.5
export const STROKE_MIN = 3
/** Contraste élevé (story 14.3) : WCAG 1.4.6 pour le texte, et le seuil du texte pour les bords. */
export const HIGH_TEXT_MIN = 7
export const HIGH_STROKE_MIN = 4.5

export function parseColor(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i)
  if (hex) {
    const n = parseInt(hex[1], 16)
    const a = hex[2] ? parseInt(hex[2], 16) / 255 : 1
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/)
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((part) => part.trim())
    return [Number(r), Number(g), Number(b), Number(a)]
  }
  throw new Error(`couleur illisible : ${value}`)
}

/** Couleur translucide posée sur un fond opaque. */
function over(top: string, [br, bg, bb]: Rgb): Rgb {
  const [r, g, b, a] = parseColor(top)
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)]
}

function luminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** `background` translucide : composé sur `base` ; `foreground` translucide : composé sur le résultat. */
export function contrast(foreground: string, background: string, base: string): number {
  const [r, g, b] = parseColor(base)
  const bg = over(background, [r, g, b])
  const fg = over(foreground, bg)
  const [l1, l2] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (l1 + 0.05) / (l2 + 0.05)
}

/** Couleur `#rrggbb` telle qu'une opacité de bloc la rend, à composer sur son fond. */
export function faded(color: string, opacity: string): string {
  return `${color}${Math.round(Number(opacity) * 255).toString(16).padStart(2, '0')}`
}

/**
 * Blocs atténués hors mode Focus dont le texte se lit encore : leurs textes les plus discrets et les
 * fonds où ils s'écrivent. `mainWashes` : pic des lavis de lieu sous la revue en série.
 */
export function dimmedBlocks(tokens: ThemeTokens, mainWashes: readonly string[]) {
  const { dim, text, surface, accent, ui } = tokens
  return [
    { name: 'row', opacity: dim.row, texts: [text.row, text.secondary], backgrounds: [ui.backgroundElevated] },
    {
      name: 'rejected',
      opacity: dim.rejected,
      texts: [text.dialogue, text.body, text.secondary, text.muted],
      backgrounds: [surface.base, ...mainWashes],
    },
    { name: 'idleFilter', opacity: dim.idleFilter, texts: [text.body, text.secondary, text.muted], backgrounds: [surface.node] },
    {
      name: 'stale',
      opacity: dim.stale,
      texts: [text.strong, text.row, text.body, text.secondary, text.muted, accent.text],
      backgrounds: [surface.base],
    },
  ]
}
