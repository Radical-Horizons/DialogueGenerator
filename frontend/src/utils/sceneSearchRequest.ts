/**
 * Ce qu'une recherche dans le GDD reçoit de la scène (story 15.4) : consigne tirée de la fiche,
 * fiches de l'auteur et fiches gardées imposées, fiches écartées exclues, taille visée. Fonctions pures.
 */
import type { SceneSearchStart, SelectContextRequest } from '../types/sceneSearch'
import { listFiches, sceneDroppedFiches, sceneKeptFiches } from './sceneFicheChoices'
import { pageKey } from './sceneSearch'
import {
  sceneContextBudget,
  sceneTones,
  sheetEntryNames,
  stripBriefMentions,
  type SceneSheet,
} from './sceneSheet'
import { readNodes, resolveScriptPath, type ScriptNode } from './scriptPath'

/** Taille visée du contexte choisi : au-delà, la recherche diluerait la scène. */
export const SEARCH_MAX_TARGET_TOKENS = 15000
const OPENING_REPLIES = 5

function lineOf(node: ScriptNode): string {
  return typeof node.line === 'string' ? node.line.trim() : ''
}

/** Texte des premières répliques du chemin d'ouverture ; à défaut, des premières répliques écrites. */
export function openingReplies(rawNodes: unknown): string[] {
  const path = resolveScriptPath(rawNodes).blocks.map((block) => block.node)
  const written = path.filter(lineOf)
  return (written.length > 0 ? written : readNodes(rawNodes).filter(lineOf))
    .slice(0, OPENING_REPLIES)
    .map((node) => `${node.speaker?.trim() || 'Réplique'} : ${lineOf(node)}`)
}

/** Sans brief ni réplique, le modèle n'aurait rien à lire. */
export function hasSearchMatter(sheet: SceneSheet, rawNodes: unknown): boolean {
  return sheet.brief.trim() !== '' || openingReplies(rawNodes).length > 0
}

/**
 * Fiches imposées, par type : PNJ, PJ, lieu et fiches liées par nom, fiches gardées par id, sauf
 * celles que le GDD n'a plus.
 */
function imposedFiches(sheet: SceneSheet, lost: ReadonlySet<string>): Record<string, string[]> {
  const hints: Record<string, string[]> = {}
  const add = (type: string, name: string | undefined) => {
    const trimmed = name?.trim()
    if (!trimmed) return
    const list = (hints[type] ??= [])
    if (!list.includes(trimmed)) list.push(trimmed)
  }
  for (const npc of sheet.npcs) add('characters', npc.name)
  add('characters', sheet.pc?.name)
  // Un lieu libre n'a pas de fiche : il n'est que nommé dans la consigne.
  if (sheet.place?.entryId) add('locations', sheet.place.name)
  for (const entry of sheet.linkedEntries) add(entry.category, entry.name)
  for (const { type, element } of listFiches(sceneKeptFiches(sheet))) {
    if (!lost.has(pageKey(element.id))) add(type, element.id)
  }
  return hints
}

export function buildSceneSearchRequest(options: {
  sheet: SceneSheet
  title: string
  nodes: unknown
  searchId: string
  dialogueId: string
  catalogNames?: string[]
  /** Fiches gardées introuvables dans le GDD, par id. */
  lostIds?: readonly string[]
}): SelectContextRequest {
  const { sheet, title, nodes, searchId, dialogueId, catalogNames = [], lostIds = [] } = options
  const brief = stripBriefMentions(sheet.brief, [...sheetEntryNames(sheet), ...catalogNames]).trim()
  const tones = sceneTones(sheet)
  const budget = sceneContextBudget(sheet)
  const hints = imposedFiches(sheet, new Set(lostIds.map(pageKey)))
  // Une fiche gardée part déjà : le modèle n'a pas à la relire.
  const kept = listFiches(sceneKeptFiches(sheet))
    .map(({ element }) => element.id)
    .filter((id) => Object.values(hints).some((list) => list.includes(id)))
  const imposed = new Set(Object.values(hints).flat().map(pageKey))
  // Le serveur refuse une fiche à la fois imposée et exclue.
  const exclude = listFiches(sceneDroppedFiches(sheet))
    .map(({ element }) => element.id)
    .filter((id) => !imposed.has(pageKey(id)))
  const lines = [
    title.trim() && `Scène : ${title.trim()}`,
    sheet.npcs.length > 0 && `PNJ : ${sheet.npcs.map((npc) => npc.name).join(', ')}`,
    sheet.pc && `PJ : ${sheet.pc.name}`,
    sheet.place && `Lieu : ${sheet.place.name}`,
    tones.length > 0 && `Tons : ${tones.join(', ')}`,
    brief ? `Brief : ${brief}` : `Premières répliques :\n${openingReplies(nodes).join('\n')}`,
  ]
  return {
    user_instructions: lines.filter(Boolean).join('\n'),
    hints,
    ...(kept.length > 0 ? { hints_mode: Object.fromEntries(kept.map((id) => [id, 'full' as const])) } : {}),
    ...(exclude.length > 0 ? { exclude } : {}),
    max_tokens_target:
      budget === 'auto' ? SEARCH_MAX_TARGET_TOKENS : Math.min(budget, SEARCH_MAX_TARGET_TOKENS),
    search_id: searchId,
    dialogue_id: dialogueId,
  }
}

/** Distribution, lieu, tons et brief du lancement, gardés avec le résultat. */
export function searchStartOf(sheet: SceneSheet): SceneSearchStart {
  const ref = (value: { name: string; entryId: string | null }) => ({ name: value.name, entryId: value.entryId })
  return {
    npcs: sheet.npcs.map(ref),
    pc: sheet.pc ? ref(sheet.pc) : null,
    place: sheet.place ? ref(sheet.place) : null,
    tones: sceneTones(sheet),
    brief: sheet.brief,
  }
}

