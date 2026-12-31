/**
 * Lignes de l'Accueil (story 20.26 lot A ; board `Bibliotheque`, vue Liste) : comptes, extrait
 * et distribution d'une scène, depuis le listing seul.
 */
import type { SceneCastMember, UnityDialogueMetadata } from '../../../types/api'
import { parseDialogueLine, visibleDialogueBlocks, type DialogueLineBlockKind } from '../../../utils/dialogueLineBlocks'
import { PLAYABLE_CHARACTERS, speakerKey } from '../../../utils/sceneDramatis'
import { groupThousands } from '../../../utils/scriptPath'
import { formatSceneModified, sceneReplyLabel } from '../../../utils/sceneRoute'

export type SceneMetaTone = 'body' | 'pending' | 'muted'

export interface SceneMetaPart {
  text: string
  tone: SceneMetaTone
}

function counted(count: number | null | undefined, one: string, many: string): string | null {
  if (typeof count !== 'number' || count <= 0) return null
  return `${groupThousands(count)} ${count > 1 ? many : one}`
}

function parts(entries: Array<[string | null, SceneMetaTone]>): SceneMetaPart[] {
  return entries.flatMap(([text, tone]) => (text ? [{ text, tone }] : []))
}

/**
 * Carte de la vue Couvertures (story 20.20 lot C, board `Ambiance`) : répliques et « À VALIDER » à
 * côté des portraits (`counts`), puis l'ouverture aux invités pour tout compte, les suites et
 * réponses vides (`tallies`) et la date (`modified`), dans l'ordre de la ligne.
 */
export function sceneCardMeta(
  scene: UnityDialogueMetadata,
  now: Date = new Date(),
): { counts: SceneMetaPart[]; tallies: SceneMetaPart[]; modified: SceneMetaPart[] } {
  return {
    counts: parts([
      [sceneReplyLabel(scene.reply_count), 'body'],
      [counted(scene.pending_count, 'À VALIDER', 'À VALIDER'), 'pending'],
    ]),
    tallies: parts([
      [scene.guest_visible && scene.capabilities?.can_edit ? 'OUVERTE AUX INVITÉS' : null, 'muted'],
      [counted(scene.open_slot_count, 'SUITE À ÉCRIRE', 'SUITES À ÉCRIRE'), 'muted'],
      [counted(scene.empty_choice_count, 'RÉPONSE VIDE', 'RÉPONSES VIDES'), 'muted'],
    ]),
    modified: parts([[formatSceneModified(scene.modified_time, now), 'muted']]),
  }
}

/** « 19 RÉPLIQUES · 2 À VALIDER · 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE … » ; compte nul omis. */
export function sceneMetaParts(scene: UnityDialogueMetadata, now: Date = new Date()): SceneMetaPart[] {
  const { counts, tallies, modified } = sceneCardMeta(scene, now)
  return [...counts, ...tallies, ...modified]
}

/** « 4 SCÈNES · 84 RÉPLIQUES · 363 SUITES À ÉCRIRE » ; aucune suite : le dernier compte est omis. */
export function sceneHomeSummary(scenes: readonly UnityDialogueMetadata[]): string {
  const replies = scenes.reduce((sum, s) => sum + (typeof s.reply_count === 'number' ? s.reply_count : 0), 0)
  const slots = scenes.reduce((sum, s) => sum + (typeof s.open_slot_count === 'number' ? s.open_slot_count : 0), 0)
  const parts = [
    `${groupThousands(scenes.length)} ${scenes.length <= 1 ? 'SCÈNE' : 'SCÈNES'}`,
    `${groupThousands(replies)} ${replies <= 1 ? 'RÉPLIQUE' : 'RÉPLIQUES'}`,
  ]
  const slotText = counted(slots, 'SUITE À ÉCRIRE', 'SUITES À ÉCRIRE')
  if (slotText) parts.push(slotText)
  return parts.join(' · ')
}

export interface SceneExcerptView {
  kind: DialogueLineBlockKind
  text: string
}

/** Astérisques isolés (`**gras**` n'en compte pas), comme `parseDialogueLine`. */
const SINGLE_ASTERISK = /(?<!\*)\*(?!\*)/g

/**
 * Extrait d'ouverture : le premier passage seul — une didascalie (`*…*` en tête) en italique
 * sans-serif, sinon la parole entre « » — jusqu'au premier changement de genre. La coupe du
 * serveur (« … ») peut laisser une didascalie ouverte (nombre impair de `*`) : elle est refermée,
 * comme `formatNodeLinePreview`. Un `*` non fermé ailleurs reste du texte.
 */
export function sceneExcerptView(excerpt: string | null | undefined): SceneExcerptView | null {
  if (typeof excerpt !== 'string' || !excerpt.trim()) return null
  const cutInNarration = excerpt.endsWith('…') && (excerpt.match(SINGLE_ASTERISK)?.length ?? 0) % 2 === 1
  const blocks = visibleDialogueBlocks(parseDialogueLine(cutInNarration ? `${excerpt}*` : excerpt))
  const first = blocks[0]
  if (!first) return null
  const run = blocks.findIndex((block) => block.kind !== first.kind)
  const text = (run < 0 ? blocks : blocks.slice(0, run)).map((block) => block.text).join(' ')
  return { kind: first.kind, text }
}

export interface SceneCastEntry {
  name: string
  role: SceneCastMember['role']
  initials: string
  /** Rang parmi les PNJ (pastille `speaker.first`, `speaker.second`) ; `null` pour le PJ. */
  npcIndex: number | null
  /** Fiche GDD de la fiche de scène (portrait du lot B, story 20.20) ; `null` sans fiche ou nom libre. */
  entryId: string | null
}

const PLAYABLE_KEYS = new Set(PLAYABLE_CHARACTERS.map((name) => speakerKey(name)))

/** Premières lettres des deux premiers mots, élision `l'` / `d'` retirée (« Korga l'Effritée » → KE). */
export function castInitials(name: string): string {
  const words = name
    .split(/\s+/)
    .map((word) => word.replace(/^[ldLD]['’‘ʼ]/, ''))
    .map((word) => word.match(/\p{L}|\p{N}/u)?.[0] ?? '')
    .filter(Boolean)
  return words.slice(0, 2).join('').toUpperCase()
}

/**
 * Distribution de la ligne : celle de la fiche (PNJ puis PJ) ; sans fiche, les locuteurs du
 * dialogue, PJ si le nom est un personnage jouable, sinon PNJ. Un nom sans fiche liée prend celle
 * que le serveur a reconnue (`speaker_entries`), pour son portrait.
 */
export function sceneCast(scene: UnityDialogueMetadata): SceneCastEntry[] {
  const members: SceneCastMember[] =
    scene.cast && scene.cast.length > 0
      ? scene.cast
      : (scene.speakers ?? [])
          .filter((name) => typeof name === 'string' && name.trim() !== '')
          .map((name) => ({ name: name.trim(), role: PLAYABLE_KEYS.has(speakerKey(name)) ? 'pc' : 'npc' }))
  // Un même personnage (même `speakerKey`) une seule fois : première graphie, rôle PJ s'il l'est quelque part.
  const unique = new Map<string, SceneCastMember>()
  for (const member of members) {
    const key = speakerKey(member.name)
    const seen = unique.get(key)
    const entryId = member.entry_id ?? scene.speaker_entries?.[member.name] ?? null
    if (!seen) unique.set(key, { name: member.name, role: member.role, entry_id: entryId })
    else {
      if (member.role === 'pc') seen.role = 'pc'
      if (!seen.entry_id && entryId) seen.entry_id = entryId
    }
  }
  const deduped = [...unique.values()]
  const ordered = [...deduped.filter((m) => m.role === 'npc'), ...deduped.filter((m) => m.role === 'pc')]
  let npcRank = 0
  return ordered.map((member) => ({
    name: member.name,
    role: member.role,
    initials: castInitials(member.name),
    npcIndex: member.role === 'npc' ? npcRank++ : null,
    entryId: member.entry_id ?? null,
  }))
}

/** Barre de sélection de l'Accueil (lot C) : « 1 SÉLECTIONNÉE », « 3 SÉLECTIONNÉES ». */
export function selectedScenesLabel(count: number): string {
  return `${count} ${count > 1 ? 'SÉLECTIONNÉES' : 'SÉLECTIONNÉE'}`
}
