/**
 * Adresse de la page d'aide (story 20.22) et découpage du texte d'une section de guide :
 * paragraphes séparés par une ligne vide, listes en `- `. Les guides d'auteur n'utilisent rien d'autre.
 */
export const HELP_PATH = '/aide'
export const HELP_GUIDE_PARAM = 'guide'
/** Guide ouvert sans `?guide=` : la description des écrans. */
export const HELP_DEFAULT_GUIDE = 'ecrans'

export function helpHref(guideId?: string | null, sectionId?: string | null): string {
  const base = guideId ? `${HELP_PATH}?${new URLSearchParams({ [HELP_GUIDE_PARAM]: guideId }).toString()}` : HELP_PATH
  return sectionId ? `${base}#${encodeURIComponent(sectionId)}` : base
}

/**
 * Section visée par le hash de l'adresse. Un hash mal encodé (lien tronqué, collé) ne se décode
 * pas : il est gardé brut, ne désigne aucune section, et la page s'ouvre en haut.
 */
export function helpAnchorFromHash(hash: string): string {
  const raw = hash.replace(/^#/, '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export type HelpBlock ={ kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] }

const LIST_ITEM = /^\s*[-*]\s+/
const CONTINUATION = /^\s{2,}\S/

/** Paragraphes (lignes jointes) et listes `- `, même collés l'un à l'autre sans ligne vide. */
export function parseHelpText(text: string): HelpBlock[] {
  const blocks: HelpBlock[] = []
  for (const chunk of text.split(/\n\s*\n/)) {
    let paragraph: string[] = []
    let list: string[] | null = null
    const flushParagraph = () => {
      if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') })
      paragraph = []
    }
    const flushList = () => {
      if (list?.length) blocks.push({ kind: 'list', items: list })
      list = null
    }
    for (const line of chunk.split('\n')) {
      if (!line.trim()) continue
      if (LIST_ITEM.test(line)) {
        flushParagraph()
        list = list ?? []
        list.push(line.replace(LIST_ITEM, '').trim())
      } else if (list && CONTINUATION.test(line)) {
        list[list.length - 1] += ` ${line.trim()}`
      } else {
        flushList()
        paragraph.push(line.trim())
      }
    }
    flushParagraph()
    flushList()
  }
  return blocks
}

export interface HelpInline {
  text: string
  strong?: boolean
  code?: boolean
}

/** `**gras**` et `` `code` `` ; un marqueur non fermé reste du texte. */
export function parseHelpInline(text: string): HelpInline[] {
  const parts: HelpInline[] = []
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) parts.push({ text: text.slice(last, index) })
    if (match[1] !== undefined) parts.push({ text: match[1], strong: true })
    else parts.push({ text: match[2]!, code: true })
    last = index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}
