/**
 * Logique pure de l'écran « Fiches du GDD » (board `Fiches`) : filtre, groupes, libellés.
 */
import type { GddFicheCategory, GddFicheSummary } from '../../types/gddFiches'

export const FICHES_PATH = '/fiches'
export const DEFAULT_FICHES_CATEGORY = 'personnages'

/** Nom de la catégorie dans les phrases : « Filtrer les personnages… », « Aucun personnage… ». */
const CATEGORY_WORDS: Record<string, { plural: string; none: string }> = {
  personnages: { plural: 'personnages', none: 'Aucun personnage ne correspond.' },
  lieux: { plural: 'lieux', none: 'Aucun lieu ne correspond.' },
  objets: { plural: 'objets', none: 'Aucun objet ne correspond.' },
  especes: { plural: 'espèces', none: 'Aucune espèce ne correspond.' },
  communautes: { plural: 'communautés', none: 'Aucune communauté ne correspond.' },
}

export function categoryPlural(category: GddFicheCategory): string {
  return CATEGORY_WORDS[category.key]?.plural ?? category.label.toLowerCase()
}

export function filterPlaceholder(category: GddFicheCategory): string {
  return `Filtrer les ${categoryPlural(category)}…`
}

export function noMatchMessage(category: GddFicheCategory): string {
  const none = CATEGORY_WORDS[category.key]?.none ?? 'Aucune fiche ne correspond.'
  return `${none} Les fiches dont le nom, l'épithète ou l'occupation contient la recherche s'affichent ici.`
}

export function fichesHref(category: string, ficheId?: string | null): string {
  const params = new URLSearchParams({ cat: category })
  if (ficheId) params.set('fiche', ficheId)
  return `${FICHES_PATH}?${params.toString()}`
}

/** Comparaison sans accents ni casse, apostrophes unifiées. */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘]/g, "'")
}

/** Id de page Notion comparable : sans tirets, en minuscules. */
export function normalizeNotionId(id: string): string {
  return id.replace(/-/g, '').toLowerCase()
}

export function ficheMatches(fiche: GddFicheSummary, query: string): boolean {
  const q = normalizeSearch(query.trim())
  if (!q) return true
  return normalizeSearch([fiche.name, fiche.epithet, fiche.occupation, fiche.type].join(' ')).includes(q)
}

function byName(a: GddFicheSummary, b: GddFicheSummary): number {
  return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
}

export interface FicheGroup {
  key: 'scenes' | 'others'
  label: string
  fiches: GddFicheSummary[]
}

/** « DANS LES SCÈNES — n » puis « AUTRES <CATÉGORIE> — n » ; un groupe vide n'apparaît pas. */
export function groupFiches(category: GddFicheCategory, query: string): FicheGroup[] {
  const shown = category.fiches.filter((fiche) => ficheMatches(fiche, query)).sort(byName)
  const inScenes = shown.filter((fiche) => fiche.uses.length > 0)
  const others = shown.filter((fiche) => fiche.uses.length === 0)
  const groups: FicheGroup[] = []
  if (inScenes.length) groups.push({ key: 'scenes', label: `DANS LES SCÈNES — ${inScenes.length}`, fiches: inScenes })
  if (others.length) {
    groups.push({
      key: 'others',
      label: `AUTRES ${categoryPlural(category).toUpperCase()} — ${others.length}`,
      fiches: others,
    })
  }
  return groups
}

export function sceneCountLabel(count: number): string {
  return count === 1 ? '1 SCÈNE' : `${count} SCÈNES`
}

export function replyCountLabel(count: number): string {
  return count === 1 ? '1 RÉPLIQUE' : `${count} RÉPLIQUES`
}

/** Fiche affichée : celle de l'adresse, sinon la première du premier groupe (sans filtre). */
export function resolveSelectedFiche(
  category: GddFicheCategory,
  ficheId: string | null,
): GddFicheSummary | null {
  const wanted = ficheId ? category.fiches.find((fiche) => fiche.id === ficheId) : undefined
  if (wanted) return wanted
  return groupFiches(category, '')[0]?.fiches[0] ?? null
}

/** État Notion en capitales ; « A relire » s'écrit « À RELIRE ». */
export function notionStateLabel(state: string): string {
  const upper = (state || '—').toUpperCase()
  return upper.replace(/^A RELIRE$/, 'À RELIRE')
}

export type NotionStateTone = 'ok' | 'pending' | 'neutral'

export function notionStateTone(state: string): NotionStateTone {
  const n = normalizeSearch(state)
  if (n.includes('implemente')) return 'ok'
  if (n.includes('brouillon') || n.includes('gerer') || n.includes('revoir')) return 'pending'
  return 'neutral'
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Date de modification Notion en heure locale, comme `formatSyncedAt` : `22/07/2026`.
 * Une date seule (`2026-07-22`) n'a pas de fuseau et se rend telle quelle.
 */
export function formatNotionDate(iso: string | null): string | null {
  if (!iso) return null
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
}

/** Date locale d'écriture du fichier : `04/12/2026 À 09:12`. */
export function formatSyncedAt(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} À ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export interface TextSegment {
  text: string
  mono: boolean
}

/** Aucun chiffre en sans-serif : les nombres passent en mono. */
export function splitDigits(text: string): TextSegment[] {
  const out: TextSegment[] = []
  const re = /\d[\d\s,.]*\d|\d/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), mono: false })
    out.push({ text: m[0], mono: true })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), mono: false })
  return out
}

export type SectionBlock =
  | { kind: 'quotes'; quotes: string[] }
  | { kind: 'text'; paragraphs: string[] }

/**
 * Corps d'une section : une liste de répliques « … » s'affiche en citations (board), le reste
 * en paragraphes. Marques markdown simples retirées (titres `###`, gras `**`).
 */
export function parseSectionText(text: string): SectionBlock {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const quoteLine = /^[-–•]\s*«\s*(.+?)\s*»$/
  if (lines.length > 0 && lines.every((line) => quoteLine.test(line))) {
    return { kind: 'quotes', quotes: lines.map((line) => quoteLine.exec(line)![1]!) }
  }
  return {
    kind: 'text',
    paragraphs: lines.map((line) => line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '')),
  }
}
