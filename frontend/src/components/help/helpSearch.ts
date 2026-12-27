/**
 * Recherche dans l'aide (story 11.2) : locale, sans modèle. Une section est trouvée si son titre et
 * son texte contiennent tous les mots, sans tenir compte des accents ni de la casse ; les mots du
 * titre passent devant, puis l'ordre des guides.
 */
import type { HelpGuide } from '../../api/help'
import { foldSearchQuery, foldSearchText, type HighlightSegment } from '../../utils/paletteSearch'
import { plainHelpText } from './helpModel'

export const HELP_SEARCH_MIN_LENGTH = 2
/** Section sans intertitre : le texte sous le titre du guide. */
export const HELP_INTRO_SECTION_ID = 'en-bref'

/** Sections du sommaire : toutes, sauf le texte sous le titre. */
export function summarySections(guide: HelpGuide): HelpGuide['sections'] {
  return guide.sections.filter((section) => section.id !== HELP_INTRO_SECTION_ID)
}

export interface HelpResult {
  guideId: string
  sectionId: string
  guideTitle: string
  title: HighlightSegment[]
  excerpt: HighlightSegment[]
}

interface HelpIndexEntry {
  guideId: string
  sectionId: string
  guideTitle: string
  title: string
  text: string
  foldedTitle: string
  foldedText: string
}

export type HelpIndex = readonly HelpIndexEntry[]

export function buildHelpIndex(guides: readonly HelpGuide[]): HelpIndex {
  return guides.flatMap((guide) =>
    guide.sections.map((section) => {
      const title = section.id === HELP_INTRO_SECTION_ID ? guide.title : section.title
      const text = plainHelpText(section.text)
      return {
        guideId: guide.id,
        sectionId: section.id,
        guideTitle: guide.title,
        title,
        text,
        foldedTitle: foldSearchText(title),
        foldedText: foldSearchText(text),
      }
    }),
  )
}

/** Mots cherchés ; vide sous deux caractères. La ponctuation seule ne compte que si rien d'autre n'est tapé. */
export function helpSearchWords(query: string): string[] {
  const folded = foldSearchQuery(query)
  if (folded.length < HELP_SEARCH_MIN_LENGTH) return []
  const words = [...new Set(folded.split(' '))]
  const spoken = words.filter((word) => /[\p{L}\p{N}]/u.test(word))
  return spoken.length ? spoken : words
}

const EXCERPT_BEFORE = 40
const EXCERPT_AFTER = 130

/** Toutes les occurrences des mots, surlignées ; `folded` a la longueur de `text`. */
function markWords(text: string, folded: string, words: readonly string[]): HighlightSegment[] {
  const segments: HighlightSegment[] = []
  let at = 0
  while (at < text.length) {
    let start = -1
    let length = 0
    for (const word of words) {
      const index = folded.indexOf(word, at)
      if (index >= 0 && (start < 0 || index < start || (index === start && word.length > length))) {
        start = index
        length = word.length
      }
    }
    if (start < 0) break
    if (start > at) segments.push({ text: text.slice(at, start), highlight: false })
    segments.push({ text: text.slice(start, start + length), highlight: true })
    at = start + length
  }
  if (at < text.length) segments.push({ text: text.slice(at), highlight: false })
  return segments
}

/** Passage centré sur le premier mot trouvé, coupé entre deux mots ; le début du texte sans mot trouvé. */
function excerptOf(entry: HelpIndexEntry, words: readonly string[]): HighlightSegment[] {
  const { text, foldedText } = entry
  const hits = words.map((word) => foldedText.indexOf(word)).filter((index) => index >= 0)
  const hit = hits.length ? Math.min(...hits) : 0
  let start = Math.max(0, hit - EXCERPT_BEFORE)
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space >= 0 && space < hit) start = space + 1
  }
  let end = Math.min(text.length, hit + EXCERPT_AFTER)
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end)
    if (space > hit) end = space
  }
  const segments = markWords(text.slice(start, end), foldedText.slice(start, end), words)
  if (start > 0) segments.unshift({ text: '…', highlight: false })
  if (end < text.length) segments.push({ text: ' …', highlight: false })
  return segments
}

/** Sections trouvées ; `null` : rien à chercher, le guide reste affiché. */
export function searchHelp(index: HelpIndex, query: string): HelpResult[] | null {
  const words = helpSearchWords(query)
  if (words.length === 0) return null
  const ranked: { entry: HelpIndexEntry; rank: number }[] = []
  for (const entry of index) {
    if (!words.every((word) => entry.foldedTitle.includes(word) || entry.foldedText.includes(word))) continue
    const inTitle = words.filter((word) => entry.foldedTitle.includes(word)).length
    ranked.push({ entry, rank: inTitle === words.length ? 0 : inTitle > 0 ? 1 : 2 })
  }
  return ranked
    .sort((a, b) => a.rank - b.rank)
    .map(({ entry }) => ({
      guideId: entry.guideId,
      sectionId: entry.sectionId,
      guideTitle: entry.guideTitle,
      title: markWords(entry.title, entry.foldedTitle, words),
      excerpt: excerptOf(entry, words),
    }))
}

/** « 7 RÉSULTATS », « 0 RÉSULTAT ». */
export function helpCountLabel(count: number): string {
  return `${count} RÉSULTAT${count > 1 ? 'S' : ''}`
}
