/**
 * Apparence de l'interface (story 20.16, board `Reglages`) : thème, contraste, taille des répliques, mesure de
 * lecture, densité, mouvement. Modèle pur — valeurs par défaut, lecture d'une valeur stockée champ
 * par champ, bornes, et ce qui se pose sur `<html>`. L'état vit dans `store/appearanceStore.ts`.
 */
import { safeStorage } from './safeStorage'
import { USER_SETTING_STORAGE_KEYS } from './userSettingsRegistry'

export type AppearanceTheme = 'nuit' | 'papier' | 'systeme'
export type AppearanceDensity = 'confort' | 'compact'
export type AppearanceMotion = 'systeme' | 'reduire'
/**
 * Ambiance (story 20.20, board `Ambiance`) : teinte du lieu et visages. Pleine : teinte, portraits
 * et couvertures ; Réduite : teinte et initiales, aucune image ; Aucune : l'écran sans ambiance.
 */
export type AppearanceAmbiance = 'pleine' | 'reduite' | 'aucune'
/** Contraste (story 14.3, board `Reglages`) : Élevé vise 7:1 pour le texte, 4,5:1 pour les bords. */
export type AppearanceContrast = 'normal' | 'eleve' | 'systeme'
/** Contraste réellement affiché. */
export type EffectiveContrast = 'normal' | 'eleve'
/** Thème réellement affiché. */
export type EffectiveTheme = 'nuit' | 'papier'

export interface Appearance {
  theme: AppearanceTheme
  contrast: AppearanceContrast
  /** Taille des répliques (Script, Jouer), en px. */
  fontSize: number
  /** Caractères par ligne au plus. */
  measure: number
  density: AppearanceDensity
  motion: AppearanceMotion
  ambiance: AppearanceAmbiance
}

export const FONT_SIZE_MIN = 16
export const FONT_SIZE_MAX = 24
export const MEASURES = [64, 72, 80] as const

export const DEFAULT_APPEARANCE: Readonly<Appearance> = {
  theme: 'nuit',
  contrast: 'systeme',
  fontSize: 19,
  measure: 72,
  density: 'confort',
  motion: 'systeme',
  ambiance: 'pleine',
}

/** Copie locale, lue avant le premier rendu (`main.tsx`). */
export const APPEARANCE_STORAGE_KEY = USER_SETTING_STORAGE_KEYS.appearance

/**
 * Largeur moyenne d'un caractère de la colonne de lecture, en em : 72 caractères à 19 px font la
 * colonne de 640 px d'avant la story (board `Main`). Calibrée plutôt que mesurée sur la police : la
 * mesure d'Instrument Serif seule (≈ 0,32 em) aurait ramené la colonne par défaut à 444 px, alors
 * que Nuit par défaut doit rester identique au pixel ; la colonne porte aussi les réponses en sans.
 */
export const READING_CHAR_EM = 640 / (72 * 19)

const THEMES: readonly AppearanceTheme[] = ['nuit', 'papier', 'systeme']
const CONTRASTS: readonly AppearanceContrast[] = ['normal', 'eleve', 'systeme']
const DENSITIES: readonly AppearanceDensity[] = ['confort', 'compact']
const MOTIONS: readonly AppearanceMotion[] = ['systeme', 'reduire']
export const AMBIANCES: readonly AppearanceAmbiance[] = ['pleine', 'reduite', 'aucune']

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/** Une valeur stockée (copie locale ou compte) : chaque champ invalide reprend sa valeur par défaut. */
export function parseAppearance(value: unknown): Appearance {
  const raw = typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const size = raw.fontSize
  return {
    theme: pick(raw.theme, THEMES, DEFAULT_APPEARANCE.theme),
    contrast: pick(raw.contrast, CONTRASTS, DEFAULT_APPEARANCE.contrast),
    fontSize:
      typeof size === 'number' && Number.isInteger(size) && size >= FONT_SIZE_MIN && size <= FONT_SIZE_MAX
        ? size
        : DEFAULT_APPEARANCE.fontSize,
    measure: (MEASURES as readonly number[]).includes(raw.measure as number) ? (raw.measure as number) : DEFAULT_APPEARANCE.measure,
    density: pick(raw.density, DENSITIES, DEFAULT_APPEARANCE.density),
    motion: pick(raw.motion, MOTIONS, DEFAULT_APPEARANCE.motion),
    ambiance: pick(raw.ambiance, AMBIANCES, DEFAULT_APPEARANCE.ambiance),
  }
}

/** A− / A+ : un pixel de plus ou de moins, jamais au-delà des bornes. */
export function stepFontSize(current: number, delta: -1 | 1): number {
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, current + delta))
}

export function resolveTheme(theme: AppearanceTheme, systemPrefersDark: boolean): EffectiveTheme {
  if (theme === 'systeme') return systemPrefersDark ? 'nuit' : 'papier'
  return theme
}

export function resolveContrast(contrast: AppearanceContrast, systemHighContrast: boolean): EffectiveContrast {
  if (contrast === 'systeme') return systemHighContrast ? 'eleve' : 'normal'
  return contrast
}

/** Largeur de lecture en px pour une mesure et une taille. */
export function measurePx(measure: number, fontSize: number): number {
  return Math.round(measure * READING_CHAR_EM * fontSize)
}

/** Didascalies du Script et de Jouer : 15 px à 19 px (board `Reglages`, `dirFs`). */
export function directionSizePx(fontSize: number): number {
  return Math.round(fontSize * 0.79)
}

export interface AppearanceAttributes {
  theme: EffectiveTheme
  contrast: EffectiveContrast
  motion: 'system' | 'reduce'
  density: AppearanceDensity
  ambiance: AppearanceAmbiance
  readingSize: string
  readingDirectionSize: string
  readingMeasure: string
}

/** Ce que le système demande, lu par « Suivre le système ». */
export interface SystemAppearance {
  dark: boolean
  highContrast: boolean
}

export function appearanceAttributes(appearance: Appearance, system: SystemAppearance): AppearanceAttributes {
  return {
    theme: resolveTheme(appearance.theme, system.dark),
    contrast: resolveContrast(appearance.contrast, system.highContrast),
    motion: appearance.motion === 'reduire' ? 'reduce' : 'system',
    density: appearance.density,
    ambiance: appearance.ambiance,
    readingSize: `${appearance.fontSize}px`,
    readingDirectionSize: `${directionSizePx(appearance.fontSize)}px`,
    readingMeasure: `${measurePx(appearance.measure, appearance.fontSize)}px`,
  }
}

/** Pose l'apparence sur `<html>` : attributs lus par la feuille des tokens, variables de lecture. */
export function applyAppearanceAttributes(root: HTMLElement, attributes: AppearanceAttributes): void {
  root.setAttribute('data-theme', attributes.theme)
  root.setAttribute('data-contrast', attributes.contrast)
  root.setAttribute('data-motion', attributes.motion)
  root.setAttribute('data-density', attributes.density)
  // Pour les tests et un CSS éventuel : les composants lisent le store.
  root.setAttribute('data-ambiance', attributes.ambiance)
  root.style.setProperty('--dg-reading-size', attributes.readingSize)
  root.style.setProperty('--dg-reading-direction-size', attributes.readingDirectionSize)
  root.style.setProperty('--dg-reading-measure', attributes.readingMeasure)
  // Pose provisoire du script d'`index.html` : les tokens publiés portent désormais `color-scheme`.
  root.style.removeProperty('color-scheme')
}

export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  // Aucune préférence déclarée : Nuit, le défaut de l'app.
  return !window.matchMedia('(prefers-color-scheme: light)').matches
}

/** Requête inconnue du navigateur : `matches` est faux, donc contraste normal. */
export const HIGH_CONTRAST_QUERY = '(prefers-contrast: more)'

export function systemPrefersHighContrast(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(HIGH_CONTRAST_QUERY).matches
}

export function systemPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Mouvement réduit en ce moment (réglage ou système) : pour ce que le CSS ne gouverne pas (`scrollIntoView`). */
export function isMotionReduced(root: HTMLElement = document.documentElement): boolean {
  const motion = root.getAttribute('data-motion')
  if (motion === 'reduce') return true
  return systemPrefersReducedMotion()
}

/** `smooth`, sauf en mouvement réduit. */
export function scrollBehavior(): ScrollBehavior {
  return isMotionReduced() ? 'auto' : 'smooth'
}

export function loadLocalAppearance(): Appearance {
  try {
    const raw = safeStorage.getItem(APPEARANCE_STORAGE_KEY)
    return parseAppearance(raw === null ? null : JSON.parse(raw))
  } catch {
    return { ...DEFAULT_APPEARANCE }
  }
}

export function saveLocalAppearance(appearance: Appearance): void {
  safeStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance))
}

const THEME_LABEL: Record<EffectiveTheme, string> = { nuit: 'NUIT', papier: 'PAPIER' }

const AMBIANCE_LABEL: Record<AppearanceAmbiance, string> = { pleine: 'PLEINE', reduite: 'RÉDUITE', aucune: 'AUCUNE' }

/** « AMBIANCE PLEINE » (barre d'état, résumé des réglages). */
export function ambianceLabel(ambiance: AppearanceAmbiance): string {
  return `AMBIANCE ${AMBIANCE_LABEL[ambiance]}`
}

/** Résumé mono de la colonne des sections (board `Ambiance`, `reglage`) : « NUIT · AMBIANCE PLEINE ». */
export function appearanceSummary(appearance: Appearance, effective: EffectiveTheme): string {
  return `${THEME_LABEL[effective]} · ${ambianceLabel(appearance.ambiance)}`
}

/** Mention sous « Suivre le système » : « NUIT EN CE MOMENT » / « PAPIER EN CE MOMENT ». */
export function systemThemeHint(systemDark: boolean): string {
  return `${systemDark ? 'NUIT' : 'PAPIER'} EN CE MOMENT`
}

/** Mention du contraste sous « Suivre le système » : « NORMAL EN CE MOMENT » / « ÉLEVÉ EN CE MOMENT ». */
export function systemContrastHint(systemHighContrast: boolean): string {
  return `${systemHighContrast ? 'ÉLEVÉ' : 'NORMAL'} EN CE MOMENT`
}
