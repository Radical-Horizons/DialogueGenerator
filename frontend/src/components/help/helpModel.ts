/**
 * Découpage du texte d'une section de guide (stories 20.22 et 11.2) : paragraphes, listes à puces
 * et numérotées, tableaux, images livrées avec l'app, liens entre guides. Tout le reste (HTML,
 * lien externe, image inconnue) est rendu comme du texte.
 */
export type HelpBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'image'; name: string; alt: string; caption: string }

const BULLET = /^\s*[-*]\s+/
const NUMBERED = /^\s*\d+[.)]\s+/
const CONTINUATION = /^\s{2,}\S/
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_RULE = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/
/** Une image seule sur sa ligne : `![texte](nom "légende")`. */
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s"]*)(?:\s+"([^"]*)")?\)\s*$/

const cells = (line: string): string[] =>
  line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())

/** Blocs d'une section, même collés l'un à l'autre sans ligne vide. */
export function parseHelpText(text: string): HelpBlock[] {
  const blocks: HelpBlock[] = []
  for (const chunk of text.split(/\n\s*\n/)) {
    let paragraph: string[] = []
    let list: { ordered: boolean; items: string[] } | null = null
    const flush = () => {
      if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') })
      if (list) blocks.push({ kind: 'list', ...list })
      paragraph = []
      list = null
    }
    const lines = chunk.split('\n').filter((line) => line.trim())
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]!
      const image = IMAGE_LINE.exec(line)
      const marker = BULLET.test(line) ? BULLET : NUMBERED.test(line) ? NUMBERED : null
      if (image) {
        flush()
        blocks.push({ kind: 'image', name: image[2]!, alt: image[1]!.trim(), caption: image[3]?.trim() ?? '' })
      } else if (TABLE_ROW.test(line) && TABLE_RULE.test(lines[i + 1] ?? '')) {
        flush()
        const rows: string[][] = []
        let next = i + 2
        while (next < lines.length && TABLE_ROW.test(lines[next]!)) rows.push(cells(lines[next++]!))
        blocks.push({ kind: 'table', head: cells(line), rows })
        i = next - 1
      } else if (marker) {
        const ordered = marker === NUMBERED
        const current = list as { ordered: boolean; items: string[] } | null
        if (paragraph.length || (current && current.ordered !== ordered)) flush()
        list = list ?? { ordered, items: [] }
        list.items.push(line.replace(marker, '').trim())
      } else if (list && CONTINUATION.test(line)) {
        list.items[list.items.length - 1] += ` ${line.trim()}`
      } else {
        if (list) flush()
        paragraph.push(line.trim())
      }
    }
    flush()
  }
  return blocks
}

export interface HelpLinkTarget {
  /** `null` : une section du guide ouvert. */
  guideId: string | null
  sectionId: string | null
}

export interface HelpInline {
  text: string
  strong?: boolean
  code?: boolean
  /** Didascalie `*…*` : les astérisques font partie du texte, comme dans une réplique. */
  direction?: boolean
  link?: HelpLinkTarget
}

const GUIDE_TARGET = /^(?:([a-z0-9][a-z0-9-]*)\.md)?(?:#([a-z0-9][a-z0-9-]*))?$/

/** `guide.md#ancre`, `guide.md` ou `#ancre` ; toute autre adresse n'est pas un lien. */
export function parseHelpTarget(target: string): HelpLinkTarget | null {
  const match = target ? GUIDE_TARGET.exec(target) : null
  return match ? { guideId: match[1] ?? null, sectionId: match[2] ?? null } : null
}

/** `**gras**`, `` `code` ``, `*didascalie*`, `[lien](guide.md#ancre)` ; un marqueur non fermé reste du texte. */
export function parseHelpInline(text: string): HelpInline[] {
  const parts: HelpInline[] = []
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*|!?\[([^\]]+)\]\(([^)]*)\)/g
  let last = 0
  const push = (part: HelpInline) => {
    const previous = parts[parts.length - 1]
    const plain = Object.keys(part).length === 1
    if (plain && previous && Object.keys(previous).length === 1) previous.text += part.text
    else parts.push(part)
  }
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) push({ text: text.slice(last, index) })
    if (match[1] !== undefined) push({ text: match[1], code: true })
    else if (match[2] !== undefined) push({ text: match[2], strong: true })
    else if (match[3] !== undefined) push({ text: `*${match[3]}*`, direction: true })
    else {
      const link = match[0].startsWith('!') ? null : parseHelpTarget(match[5]!.trim())
      push(link ? { text: match[4]!, link } : { text: match[4]! })
    }
    last = index + match[0].length
  }
  if (last < text.length) push({ text: text.slice(last) })
  return parts
}

/** Texte d'une section tel qu'il se lit, sans balisage : ce que la recherche parcourt et cite. */
export function plainHelpText(text: string): string {
  const inline = (value: string) =>
    parseHelpInline(value)
      .map((part) => part.text)
      .join('')
  return parseHelpText(text)
    .flatMap((block) => {
      if (block.kind === 'paragraph') return [inline(block.text)]
      if (block.kind === 'list') return block.items.map(inline)
      if (block.kind === 'table') return [block.head, ...block.rows].map((row) => row.map(inline).join(' · '))
      return [block.caption || block.alt]
    })
    .filter(Boolean)
    .join(' ')
}
