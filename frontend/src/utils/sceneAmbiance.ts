/**
 * Ambiance d'une scène (story 20.20 lot A, architecture A16, board `Ambiance`) : teinte du lieu et
 * lavis qui en découlent. Modèle pur.
 *
 * La teinte vit dans la fiche de scène (`scene.place.tint`, fichier compagnon, jamais exporté vers
 * Unity). Sans teinte choisie, elle se tire du nom du lieu : deux scènes au même lieu ont la même
 * teinte sans geste. Sans lieu, aucune teinte. Les lavis ne touchent que les fonds, jamais un texte.
 */
import { tokenRef, tokenVarName } from '../theme/publishTokens'
import { ambianceLabel, type AppearanceAmbiance, type EffectiveTheme } from './appearance'
import { speakerKey } from './sceneDramatis'
import type { SceneSheet } from './sceneSheet'

export const TINT_KEYS = ['braise', 'cuivre', 'ocre', 'mousse', 'ardoise', 'violet', 'prune', 'cendre'] as const
export type TintKey = (typeof TINT_KEYS)[number]

/** Nom de la teinte en mono (puce de lieu, barre d'état) et pour les lecteurs d'écran. */
export const TINT_NAMES: Record<TintKey, string> = {
  braise: 'BRAISE',
  cuivre: 'CUIVRE',
  ocre: 'OCRE',
  mousse: 'MOUSSE',
  ardoise: 'ARDOISE',
  violet: 'VIOLET',
  prune: 'PRUNE',
  cendre: 'CENDRE',
}

export const TINT_LABELS: Record<TintKey, string> = {
  braise: 'Braise',
  cuivre: 'Cuivre',
  ocre: 'Ocre',
  mousse: 'Mousse',
  ardoise: 'Ardoise',
  violet: 'Violet',
  prune: 'Prune',
  cendre: 'Cendre',
}

export function isTintKey(value: unknown): value is TintKey {
  return typeof value === 'string' && (TINT_KEYS as readonly string[]).includes(value)
}

/** FNV-1a 32 bits : stable d'une session, d'un poste et d'une version à l'autre. */
function hash(text: string): number {
  let value = 0x811c9dc5
  for (const char of text) {
    value ^= char.codePointAt(0) ?? 0
    value = Math.imul(value, 0x01000193) >>> 0
  }
  return value
}

/** Teinte par défaut d'un lieu : tirée de son nom normalisé (casse, accents, apostrophes). */
export function defaultPlaceTint(name: string): TintKey | null {
  const key = speakerKey(name)
  if (!key) return null
  return TINT_KEYS[hash(key) % TINT_KEYS.length]
}

export interface PlaceLike {
  name?: unknown
  tint?: unknown
}

function placeName(place: PlaceLike | null | undefined): string | null {
  return place && typeof place.name === 'string' && place.name.trim() ? place.name : null
}

/** Teinte choisie dans la fiche, seulement si elle est connue. */
export function chosenPlaceTint(place: PlaceLike | null | undefined): TintKey | null {
  return placeName(place) !== null && isTintKey(place?.tint) ? (place?.tint as TintKey) : null
}

/** Teinte d'un lieu : choisie, sinon celle de son nom ; `null` sans lieu (R22-A1 à A3). */
export function placeTint(place: PlaceLike | null | undefined): TintKey | null {
  const name = placeName(place)
  if (name === null) return null
  return chosenPlaceTint(place) ?? defaultPlaceTint(name)
}

/** Fiche avec cette teinte sur son lieu ; sans lieu, inchangée. */
export function withPlaceTint(sheet: SceneSheet, tint: TintKey): SceneSheet {
  if (!sheet.place) return sheet
  return { ...sheet, place: { ...sheet.place, tint } }
}

/** Point du classeur et de la puce de lieu. */
/**
 * La teinte choisie suit le lieu tant qu'on écrit ou efface en fin de nom (l'un des noms normalisés
 * commence par l'autre) ; un autre lieu la perd, pour que même lieu donne même teinte (R22-A1).
 */
export function keepsPlaceTint(previousName: string, nextName: string): boolean {
  const before = speakerKey(previousName)
  const after = speakerKey(nextName)
  return before.startsWith(after) || after.startsWith(before)
}

export function tintAccent(tint: TintKey): string {
  return tokenRef('ambiance', `${tint}Accent`)
}

function wash(tint: TintKey, alpha: number): string {
  return `rgba(var(${tokenVarName('ambiance', `${tint}Wash`)}), ${alpha})`
}

export interface AmbianceWashes {
  /** Bandeau de la fiche : dégradé de gauche à droite. */
  hero: string
  /** Zone de lecture : halo depuis le haut à gauche. */
  main: string
  /** Anneau de la pastille de marge. */
  ring: string
}

/** Lavis du board, tels quels ; en Papier, opacités × 0,75. */
export function ambianceWashes(tint: TintKey, theme: EffectiveTheme): AmbianceWashes {
  const scale = theme === 'papier' ? 0.75 : 1
  const a = (alpha: number) => Number((alpha * scale).toFixed(4))
  return {
    hero: `linear-gradient(90deg, ${wash(tint, a(0.05))} 0%, ${wash(tint, a(0.16))} 100%)`,
    main: `radial-gradient(90% 70% at 20% 0%, ${wash(tint, a(0.09))} 0%, ${wash(tint, a(0.03))} 55%, ${wash(tint, 0)} 85%)`,
    ring: wash(tint, theme === 'papier' ? 0.55 : 0.6),
  }
}

/** Teinte et visages affichés (Pleine, Réduite) ; Aucune rend l'écran sans ambiance. */
export function ambianceShown(level: AppearanceAmbiance): boolean {
  return level !== 'aucune'
}

/**
 * Segment de la barre d'état (board `Ambiance`, `ambianceStatus`) : « AMBIANCE PLEINE · BRAISE » dans
 * une scène teintée, « AMBIANCE PLEINE » ailleurs. Aucune rend la barre du board `Main` : `null`.
 */
export function ambianceStatusLabel(level: AppearanceAmbiance, tint: TintKey | null): string | null {
  if (!ambianceShown(level)) return null
  const name = ambianceLabel(level)
  return tint ? `${name} · ${TINT_NAMES[tint]}` : name
}

export interface HomeWashes {
  /** Halo de la page d'accueil, de la teinte de la scène à reprendre (`homeWash`). */
  home: string
  /** Carte REPRENDRE (`resumeWash`). */
  resume: string
  /** Fond de la couverture d'une carte (`coverOf`). */
  cover: string
  /** Fond de la couverture réduite de la carte REPRENDRE (`coverWash`). */
  resumeCover: string
  /** Anneau du portrait d'une couverture (`c.ring`). */
  portraitRing: string
  /** Anneau des initiales d'une couverture (`c.initRing`, `coverRing`). */
  initialsRing: string
}

/**
 * Lavis de l'accueil (board `Ambiance`, écran `accueil`, lot C), tels quels ; en Papier, opacités
 * × 0,75. Les fonds se posent sur le fond de l'app, comme au board (`…, t.app`).
 */
export function homeWashes(tint: TintKey, theme: EffectiveTheme, base: string): HomeWashes {
  const scale = theme === 'papier' ? 0.75 : 1
  const a = (alpha: number) => Number((alpha * scale).toFixed(4))
  return {
    home: `radial-gradient(70% 45% at 25% 0%, ${wash(tint, a(0.07))} 0%, ${wash(tint, 0)} 80%), ${base}`,
    resume: `radial-gradient(70% 160% at 0% 0%, ${wash(tint, a(0.14))} 0%, ${wash(tint, a(0.03))} 60%, ${wash(tint, 0)} 85%), ${base}`,
    cover: `radial-gradient(60% 90% at 50% 40%, ${wash(tint, a(0.28))} 0%, ${wash(tint, a(0.07))} 60%, ${wash(tint, 0)} 90%), ${base}`,
    resumeCover: `radial-gradient(60% 90% at 50% 45%, ${wash(tint, a(0.28))} 0%, ${wash(tint, a(0.07))} 60%, ${wash(tint, 0)} 90%), ${base}`,
    portraitRing: wash(tint, a(0.12)),
    initialsRing: wash(tint, a(0.14)),
  }
}
