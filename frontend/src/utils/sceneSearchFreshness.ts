/**
 * Pourquoi une recherche dans le GDD est à refaire (story 15.6) : la fiche de scène comparée, champ
 * par champ, à ce qu'elle disait au lancement, et les fiches choisies que le GDD n'a plus.
 * Une valeur du lancement absente ou illisible n'est pas comparée. Fonctions pures.
 */
import { speakerKey } from './sceneDramatis'
import { pageKey, sceneGddSearch } from './sceneSearch'
import { sceneTones, type SceneRef, type SceneSheet } from './sceneSheet'

export interface StaleReason {
  /** Repère du tiroir : « LIEU ». */
  label: string
  /** « Nécropole au lieu de Caravane-atelier ». */
  text: string
  /** Dans l'infobulle de la barre d'état : « lieu ». */
  short: string
}

type Ref = Pick<SceneRef, 'name'> & { entryId?: string | null }

function isRef(value: unknown): value is Ref {
  if (typeof value !== 'object' || value === null) return false
  const { name, entryId } = value as Record<string, unknown>
  return typeof name === 'string' && (entryId === undefined || entryId === null || typeof entryId === 'string')
}

/** Par id de page si les deux côtés en ont un : une fiche renommée reste la même. */
function sameRef(a: Ref, b: Ref): boolean {
  return a.entryId && b.entryId ? pageKey(a.entryId) === pageKey(b.entryId) : speakerKey(a.name) === speakerKey(b.name)
}

/** Ni les espaces ni le `@` d'une mention ne changent ce que dit le brief. */
function briefText(brief: string): string {
  return brief.normalize('NFC').replace(/@(?=\S)/g, '').replace(/\s+/g, ' ').trim()
}

/** « Kesh ajouté, Grish T'vok retiré » ; `null` sans écart, l'ordre ne compte pas. */
function listChange(before: Ref[], now: Ref[]): string | null {
  const absentFrom = (others: Ref[]) => (ref: Ref) => !others.some((other) => sameRef(ref, other))
  const parts = [
    ...now.filter(absentFrom(before)).map(({ name }) => `${name} ajouté`),
    ...before.filter(absentFrom(now)).map(({ name }) => `${name} retiré`),
  ]
  return parts.length > 0 ? parts.join(', ') : null
}

/** « X au lieu de Y », « X, aucun à la recherche », « Aucun, au lieu de Y » ; `null` sans écart. */
function replacement(before: Ref | null, now: Ref | null): string | null {
  if (before && now) return sameRef(before, now) ? null : `${now.name} au lieu de ${before.name}`
  if (now) return `${now.name}, aucun à la recherche`
  return before ? `Aucun, au lieu de ${before.name}` : null
}

const isRefOrNone = (value: unknown): value is Ref | null => value === null || isRef(value)

/** `lostNames` : fiches choisies ou gardées absentes du GDD. Vide sans recherche. */
export function searchStaleReasons(sheet: SceneSheet, lostNames: readonly string[]): StaleReason[] {
  const search = sceneGddSearch(sheet)
  if (!search) return []
  const start = (search.start && typeof search.start === 'object' ? search.start : {}) as Record<string, unknown>
  const reasons: StaleReason[] = []
  const add = (label: string, short: string, text: string | null) => {
    if (text !== null) reasons.push({ label, short, text })
  }

  if (typeof start.brief === 'string') {
    add('BRIEF', 'brief', briefText(start.brief) === briefText(sheet.brief) ? null : 'modifié')
  }
  if (Array.isArray(start.npcs) && start.npcs.every(isRef)) add('PNJ', 'PNJ', listChange(start.npcs, sheet.npcs))
  if (isRefOrNone(start.pc)) add('PJ', 'PJ', replacement(start.pc, sheet.pc))
  if (isRefOrNone(start.place)) add('LIEU', 'lieu', replacement(start.place, sheet.place))
  if (Array.isArray(start.tones) && start.tones.every((tone) => typeof tone === 'string')) {
    const named = (tones: string[]): Ref[] => tones.map((name) => ({ name }))
    add('TONS', 'tons', listChange(named(start.tones as string[]), named(sceneTones(sheet))))
  }
  if (lostNames.length > 0) {
    const plural = lostNames.length > 1
    add(plural ? 'INTROUVABLES' : 'INTROUVABLE', plural ? 'fiches introuvables' : 'fiche introuvable', lostNames.join(', '))
  }
  return reasons
}

/** « Recherche à refaire : brief, lieu, fiche introuvable ». */
export function staleSearchTitle(reasons: readonly StaleReason[]): string {
  return `Recherche à refaire : ${reasons.map(({ short }) => short).join(', ')}`
}
