/**
 * Ce que le tiroir Contexte montre d'une fiche envoyée : verrou, mode et geste pour le changer,
 * raison, choix de l'auteur (board `Contexte`, stories 15.4 et 15.5). Fonctions pures.
 */
import type { ContextSelection } from '../../../types/api'
import type { PromptPreviewItem } from '../../../types/graph'
import type { SelectedElement } from '../../../types/sceneSearch'
import {
  isFullFiche,
  joinedFiches,
  joinedReason,
  sceneKeptFiches,
  setFullFiche,
} from '../../../utils/sceneFicheChoices'
import {
  chosenPart,
  findSearchElement,
  isImposed,
  pageKey,
  sceneGddSearch,
  searchModeLabel,
  type SearchModeLabel,
} from '../../../utils/sceneSearch'
import {
  CATEGORIES_WITH_MODE,
  setLinkedEntryMode,
  type SceneLinkedEntry,
  type SceneSheet,
} from '../../../utils/sceneSheet'
import { speakerKey } from '../../../utils/sceneDramatis'

export interface FicheMode {
  label: SearchModeLabel
  /** Suite du nom accessible : « Grish : passer en complet ». */
  action: string
  title: string
  /** Absent : la fiche part toujours ainsi. */
  toggle?: (sheet: SceneSheet) => SceneSheet
}

export interface FicheRow {
  lock?: string
  removable: boolean
  mode: FicheMode | null
  /** Raison d'une fiche choisie, ou sections ajoutées à une fiche de l'auteur. */
  reason: string | null
  /** Ce que la raison dépliée montre. */
  element: SelectedElement | null
  /** Région du lieu : l'extrait habituel part aussi, le modèle n'a pu qu'y ajouter. */
  onExcerpt: boolean
  /** Rien de ce que la recherche avait pris n'existe plus : l'extrait habituel part à la place. */
  sectionsGone: 'PASSAGES' | 'SECTIONS' | null
  /** Fiche choisie que l'auteur peut garder ou écarter ; son id. */
  choiceId: string | null
  kept: boolean
}

const TO_FULL = { action: 'passer en complet', title: 'Envoyer la fiche entière' }
const TO_EXCERPT = { action: 'revenir à l’extrait', title: 'Revenir à l’extrait' }
const TO_SECTIONS = { action: 'revenir aux sections', title: 'Revenir aux sections de la recherche' }
const TO_PASSAGES = { action: 'revenir aux passages', title: 'Revenir aux passages de la recherche' }
const BACK = { SECTIONS: TO_SECTIONS, PASSAGES: TO_PASSAGES, EXTRAIT: TO_EXCERPT }

const hasMode = (category: string | null | undefined) =>
  (CATEGORIES_WITH_MODE as readonly string[]).includes(category ?? '')

function lockOf(item: PromptPreviewItem, sheet: SceneSheet, linked: boolean): string | undefined {
  if (item.role === 'PNJ' || item.role === 'PJ' || item.role === 'LIEU') return item.role
  const otherNpc =
    !linked && item.category === 'characters' && sheet.npcs.some((npc) => speakerKey(npc.name) === speakerKey(item.name))
  return otherNpc ? 'PNJ' : undefined
}

/** Région que le serveur ajoute pour situer le lieu de la scène. */
export function isPlaceRegion(item: PromptPreviewItem, sheet: SceneSheet): boolean {
  return item.role === 'LIEU' && speakerKey(item.name) !== speakerKey(sheet.place?.name ?? '')
}

function linkedMode(entry: SceneLinkedEntry, full: boolean, id: string | null): FicheMode {
  return {
    label: full ? 'COMPLET' : 'EXTRAIT',
    action: full ? 'passer en extrait' : 'passer en complet',
    title: full ? TO_EXCERPT.title : TO_FULL.title,
    toggle: (sheet) => {
      const next = setLinkedEntryMode(sheet, entry.category, entry.name, full ? 'excerpt' : 'full')
      return id ? setFullFiche(next, id, false) : next
    },
  }
}

/** Mode d'une fiche dont l'extrait vient de la recherche, ou des règles de la scène sous une recherche. */
function searchedMode(part: SearchModeLabel, full: boolean, id: string | null): FicheMode {
  if (part === 'COMPLET' || !id) return { label: full ? 'COMPLET' : part, ...TO_FULL }
  return { label: full ? 'COMPLET' : part, ...(full ? BACK[part] : TO_FULL), toggle: (sheet) => setFullFiche(sheet, id, !full) }
}

/**
 * Ligne d'une fiche, `null` pour une fiche choisie que l'auteur vient de retirer : l'aperçu du
 * serveur la montre encore.
 *
 * Une fiche choisie, une fiche imposée au lancement et la région du lieu suivent la recherche. Une
 * fiche que l'auteur a liée depuis garde sa propre règle. Sans recherche, seules les fiches gardées,
 * région du lieu comprise, ont un mode de plus. `gone` : ids (`pageKey`) sans plus aucune section choisie.
 */
export function ficheRow(
  item: PromptPreviewItem,
  sheet: SceneSheet,
  selections: ContextSelection,
  gone: ReadonlySet<string> = new Set(),
): FicheRow | null {
  const found = findSearchElement(joinedFiches(sheet), item.category, item.name, item.fiche_id)
  if (item.chosen && !found) return null
  const searched = sceneGddSearch(sheet) !== null
  const entry = item.chosen
    ? undefined
    : sheet.linkedEntries.find(
        (linked) => linked.category === item.category && speakerKey(linked.name) === speakerKey(item.name),
      )
  const isRegion = isPlaceRegion(item, sheet)
  const shown = found && (item.chosen || isImposed(found) || isRegion) ? found : null
  const lostSections = Boolean(shown?.sections_chosen && !isImposed(shown) && gone.has(pageKey(shown.id)))
  const element = shown && lostSections ? { ...shown, sections: [], sections_chosen: false, mode: 'excerpt' as const } : shown
  const onExcerpt = Boolean(found && isRegion && !item.chosen && !isImposed(found)) || lostSections
  const id = item.fiche_id ?? element?.id ?? entry?.entryId ?? null
  const row: FicheRow = {
    lock: item.chosen ? undefined : lockOf(item, sheet, entry !== undefined),
    removable: entry !== undefined && !['PNJ', 'PJ', 'LIEU'].includes(item.role ?? ''),
    mode: null,
    reason: null,
    element,
    onExcerpt,
    sectionsGone: null,
    choiceId: item.chosen ? id : null,
    kept: Boolean(item.chosen && findSearchElement(sceneKeptFiches(sheet), item.category, item.name, item.fiche_id)),
  }
  if (item.role === 'FIGURANT') return row

  const full = id !== null && (searched || element !== null) && isFullFiche(sheet, id)
  const added = (element?.sections ?? []).filter((section) => section.added).map((section) => section.title)
  if (element) {
    const part = onExcerpt
      ? added.length > 0
        ? chosenPart(element)
        : 'EXTRAIT'
      : item.category === 'flags'
        ? 'COMPLET'
        : searchModeLabel(element)
    row.mode = searchedMode(part, full, id)
    row.sectionsGone = shown && lostSections && !full ? chosenPart(shown) : null
    if (row.mode.label === 'COMPLET') {
      row.element = { ...element, sections: [] }
      row.onExcerpt = false
    }
    if (item.chosen) row.reason = joinedReason(sheet, item.category ?? '', element)
    else if (added.length > 0 && !full) row.reason = `+ ${added.join(', ')}`
  } else if (entry && row.removable) {
    if (hasMode(entry.category)) row.mode = linkedMode(entry, full || entry.mode !== 'excerpt', id)
  } else if (searched && hasMode(item.category)) {
    const lists = selections as unknown as Record<string, unknown>
    const whole = lists[`${item.category}_full`]
    const sentWhole = Array.isArray(whole) && whole.some((name) => speakerKey(String(name)) === speakerKey(item.name))
    row.mode = searchedMode(sentWhole ? 'COMPLET' : 'EXTRAIT', full, id)
  }
  return row
}
