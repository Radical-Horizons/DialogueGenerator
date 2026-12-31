/**
 * Groupes et rangées de la palette CTRL+K (story 20.25, lot C ; board `Palette`) : SCÈNES,
 * RÉPLIQUES DE CETTE SCÈNE, FICHES DU GDD, COMMANDES ; DEMANDER en tête dès qu'une question est
 * tapée (story 20.22, board `Discussion`, état `palette`). Pur : la palette fournit les sources.
 */
import type { PaletteCommand } from '../../../store/commandPaletteStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import type { GddFichesSearchResponse } from '../../../types/gddFiches'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import {
  foldSearchQuery,
  highlightSegments,
  textMatches,
  type HighlightSegment,
} from '../../../utils/paletteSearch'
import { isSameScene, sceneIdFromFilename, sceneReplyLabel, sortScenesForBinder } from '../../../utils/sceneRoute'
import { pad2 } from '../../../utils/scriptPath'
import { ASK_LABELS } from '../discussion/askLabels'
import { paletteShortcutLabel } from './paletteCommands'

/** Longueur minimale d'une question pour proposer DEMANDER. */
export const PALETTE_ASK_MIN_LENGTH = 2

/** Une réplique de la scène ouverte, lue dans le graphe. */
export interface PaletteLine {
  id: string
  line: string
  title: string
  /** Affiché à droite quand la réplique n'a pas de titre ; ne se cherche pas, il est partout. */
  speaker: string
  /** Texte de ses réponses, dans l'ordre. */
  responses: readonly string[]
}

export type PaletteTarget =
  | { type: 'scene'; sceneId: string }
  | { type: 'line'; nodeId: string }
  | { type: 'fiche'; category: string; id: string }
  | { type: 'command'; command: PaletteCommand }
  /** Question au GDD (`gdd`) ou sur l'outil (`ui`), texte tel que tapé. */
  | { type: 'ask'; mode: 'gdd' | 'ui'; text: string }

export interface PaletteRow {
  key: string
  kind: 'scene' | 'line' | 'fiche' | 'command' | 'ask'
  /** Texte principal surligné (scène, réplique, extrait de fiche). */
  segments: HighlightSegment[]
  /** Nom (fiche, commande). */
  name: string
  /** Texte gris à droite (titre du nœud). */
  sub: string
  /** Le même, surligné, quand c'est le titre qui répond à la recherche. */
  subSegments?: HighlightSegment[]
  /** Mono à droite (état, id, catégorie, raccourci). */
  meta: string
  target: PaletteTarget
}

export interface PaletteGroup {
  label: string
  count: string
  rows: PaletteRow[]
}

export interface PaletteSources {
  query: string
  scenes: readonly UnityDialogueMetadata[] | null
  /** Scène ouverte et chargée dans le graphe ; `null` hors scène (écran Fiches). */
  openSceneId: string | null
  lines: readonly PaletteLine[]
  /** Dernière réponse de la recherche GDD (`null` : pas cherché, en cours ou en échec). */
  fiches: GddFichesSearchResponse | null
  commands: readonly PaletteCommand[]
  /** DEMANDER proposé (compte, tiroir possible : hors téléphone). */
  ask?: boolean
}

export interface PaletteModel {
  groups: PaletteGroup[]
  rows: PaletteRow[]
  contentCount: number
  commandCount: number
  /** Requête sans aucune scène, réplique ni fiche (le message du board s'affiche). */
  empty: boolean
}

export const PALETTE_FICHES_SHOWN = 3

/** Les 4 derniers caractères de l'id, en capitales ; `START` tel quel (board). */
export function lineMeta(nodeId: string): string {
  return nodeId === 'START' ? 'START' : nodeId.slice(-4).toUpperCase()
}

/** Sépare une requête `>…` (commandes seules) du texte cherché. */
export function parsePaletteQuery(raw: string): { commandOnly: boolean; text: string } {
  const trimmed = raw.trim()
  const commandOnly = trimmed.startsWith('>')
  return { commandOnly, text: commandOnly ? trimmed.replace(/^>\s*/, '') : trimmed }
}

/** Une rangée par réplique trouvée : par son texte, sinon par une de ses réponses, sinon par son titre. */
function lineRow(line: PaletteLine, q: string): PaletteRow | null {
  const row = (segments: HighlightSegment[], sub: string, subSegments?: HighlightSegment[]): PaletteRow => ({
    key: `line:${line.id}`,
    kind: 'line',
    segments,
    name: '',
    sub,
    subSegments,
    meta: lineMeta(line.id),
    target: { type: 'line', nodeId: line.id },
  })
  const name = line.title || line.speaker
  if (textMatches(line.line, q)) return row(highlightSegments(line.line, q, 'excerpt'), name)
  const index = line.responses.findIndex((text) => textMatches(text, q))
  if (index >= 0) {
    const response = `réponse ${pad2(index + 1)}`
    return row(highlightSegments(line.responses[index], q, 'excerpt'), name ? `${name} · ${response}` : response)
  }
  if (textMatches(line.title, q)) {
    const title = highlightSegments(line.title, q)
    return line.line ? row([{ text: line.line, highlight: false }], line.title, title) : row(title, '')
  }
  return null
}

function sceneRows(sources: PaletteSources, q: string, lineHit: boolean): PaletteRow[] {
  const scenes = sources.scenes ? sortScenesForBinder(sources.scenes) : []
  const rows: PaletteRow[] = []
  for (const scene of scenes) {
    const title = getDialogueDisplayTitle(scene)
    const isOpen = isSameScene(scene.filename, sources.openSceneId)
    if (!textMatches(title, q) && !(isOpen && lineHit)) continue
    const replies = sceneReplyLabel(scene.reply_count)
    const meta = isOpen ? ['OUVERTE', replies].filter(Boolean).join(' · ') : (replies ?? '')
    const row: PaletteRow = {
      key: `scene:${scene.filename}`,
      kind: 'scene',
      segments: highlightSegments(title, q),
      name: title,
      sub: '',
      meta,
      target: { type: 'scene', sceneId: sceneIdFromFilename(scene.filename) },
    }
    // La scène ouverte en tête : c'est elle qu'on cherche d'abord.
    if (isOpen) rows.unshift(row)
    else rows.push(row)
  }
  return rows
}

function ficheRows(fiches: GddFichesSearchResponse, q: string): PaletteRow[] {
  return fiches.results.slice(0, PALETTE_FICHES_SHOWN).map((fiche) => ({
    key: `fiche:${fiche.category}:${fiche.id}`,
    kind: 'fiche' as const,
    segments: fiche.in_name
      ? [{ text: fiche.excerpt, highlight: false }]
      : highlightSegments(fiche.excerpt, q),
    name: fiche.name,
    sub: '',
    meta: fiche.category_label.toUpperCase() + (!fiche.in_name && fiche.hits ? ` · ${fiche.hits}` : ''),
    target: { type: 'fiche' as const, category: fiche.category, id: fiche.id },
  }))
}

export function buildPaletteModel(sources: PaletteSources): PaletteModel {
  const { commandOnly, text } = parsePaletteQuery(sources.query)
  const q = foldSearchQuery(text)
  const groups: PaletteGroup[] = []
  const push = (label: string, count: string, rows: PaletteRow[]) => {
    if (rows.length) groups.push({ label, count, rows })
  }

  const question = sources.query.trim()
  if (sources.ask && !commandOnly && question.length >= PALETTE_ASK_MIN_LENGTH) {
    const labels = ASK_LABELS.palette
    push(labels.group, labels.groupHint, [
      {
        key: 'ask:gdd',
        kind: 'ask',
        segments: [],
        name: labels.gddTitle,
        sub: labels.gddSub,
        meta: labels.gddMeta,
        target: { type: 'ask', mode: 'gdd', text: question },
      },
      {
        key: 'ask:ui',
        kind: 'ask',
        segments: [],
        name: labels.uiTitle,
        sub: labels.uiSub,
        meta: labels.uiMeta,
        target: { type: 'ask', mode: 'ui', text: question },
      },
    ])
  }

  if (!commandOnly && q) {
    const lines = sources.openSceneId
      ? sources.lines.map((line) => lineRow(line, q)).filter((row): row is PaletteRow => row !== null)
      : []
    const scenes = sceneRows(sources, q, lines.length > 0)
    push('SCÈNES', String(scenes.length), scenes)
    push('RÉPLIQUES DE CETTE SCÈNE', String(lines.length), lines)
    if (sources.fiches && sources.fiches.results.length) {
      const total = sources.fiches.total
      push(
        'FICHES DU GDD',
        total > PALETTE_FICHES_SHOWN ? `${total} FICHES · ${PALETTE_FICHES_SHOWN} PREMIÈRES` : String(total),
        ficheRows(sources.fiches, q),
      )
    }
  }

  const commands = sources.commands
    .filter((c) => !commandOnly || !q || textMatches(c.label, q))
    .map<PaletteRow>((c) => ({
      key: `command:${c.id}`,
      kind: 'command',
      segments: [],
      name: c.label,
      sub: c.sub ?? '',
      meta: paletteShortcutLabel(c.shortcut),
      target: { type: 'command', command: c },
    }))
  push('COMMANDES', commandOnly ? String(commands.length) : 'TAPER > POUR LES SEULES COMMANDES', commands)

  const rows = groups.flatMap((g) => g.rows)
  const contentCount = rows.filter((r) => r.kind !== 'command' && r.kind !== 'ask').length
  return {
    groups,
    rows,
    contentCount,
    commandCount: commands.length,
    empty: !commandOnly && q.length > 0 && contentCount === 0,
  }
}
