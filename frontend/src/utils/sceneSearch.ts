/**
 * Recherche gardée par la fiche de scène (story 15.4) : lecture, envoi, fiches choisies et leurs
 * raisons en français. Fonctions pures.
 */
import type { ContextSelection } from '../types/api'
import type {
  ElementsByType,
  GddSearchSelection,
  SceneGddSearch,
  SelectedElement,
  SentSelectedElement,
} from '../types/sceneSearch'
import { speakerKey } from './sceneDramatis'
import type { SceneSheet } from './sceneSheet'

/** Recherche de la fiche ; `null` sans recherche ou si la fiche en porte une illisible. */
export function sceneGddSearch(sheet: SceneSheet | null | undefined): SceneGddSearch | null {
  const raw = sheet?.gddSearch as Partial<SceneGddSearch> | null | undefined
  if (!raw || typeof raw !== 'object' || !raw.elements || typeof raw.elements !== 'object') return null
  return raw as SceneGddSearch
}

export function withSceneGddSearch(sheet: SceneSheet, search: SceneGddSearch | null): SceneSheet {
  const next: SceneSheet = { ...sheet }
  if (search) next.gddSearch = search
  else delete next.gddSearch
  return next
}

/** Ce qui part au serveur : ni titres de sections, ni heure, ni coût. */
export function sentGddSearch(search: SceneGddSearch): GddSearchSelection {
  const sent: ElementsByType<SentSelectedElement> = {}
  for (const [type, group] of Object.entries(search.elements)) {
    sent[type] = {}
    for (const [name, element] of Object.entries(group)) {
      sent[type][name] = {
        id: element.id,
        mode: element.mode,
        section_filters: element.section_filters,
        justification: element.justification,
      }
    }
  }
  return { selected_elements: sent }
}

/**
 * Sélection sans la recherche : ce qu'un nœud garde de son contexte. La recherche vit dans la fiche
 * de scène, jamais dans le document.
 */
export function withoutGddSearch(selections: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...selections }
  delete rest.gdd_search
  return rest
}

/** La fiche était-elle dans la fiche de scène au lancement ? */
export function isImposed(element: Pick<SentSelectedElement, 'justification'>): boolean {
  return element.justification.reason === 'hint_explicit'
}

const LIST_SUFFIXES = ['', '_full', '_excerpt'] as const

/**
 * Fiches que la recherche ajoute à une sélection : ni imposée, ni ajoutée depuis par l'auteur (sa
 * règle l'emporte alors, comme au serveur).
 */
export function chosenInSelection(
  selection: ContextSelection,
): Array<{ type: string; name: string; id: string }> {
  const groups = selection.gdd_search?.selected_elements
  if (!groups) return []
  const lists = selection as unknown as Record<string, unknown>
  return Object.entries(groups).flatMap(([type, group]) => {
    const held = new Set(
      LIST_SUFFIXES.flatMap((suffix) => {
        const list = lists[`${type}${suffix}`]
        return Array.isArray(list) ? list.map(speakerKey) : []
      }),
    )
    return Object.entries(group)
      .filter(([name, element]) => !isImposed(element) && !held.has(speakerKey(name)))
      .map(([name, element]) => ({ type, name, id: element.id }))
  })
}

/** Fiche de la recherche derrière une ligne de l'aperçu, par nom puis par id d'homonyme. */
export function findSearchElement(
  search: SceneGddSearch | null,
  type: string | null | undefined,
  name: string,
  id?: string | null,
): SelectedElement | null {
  const group = search && type ? search.elements[type] : undefined
  if (!group) return null
  if (id) {
    const byId = Object.values(group).find((element) => element.id === id)
    if (byId) return byId
  }
  const key = speakerKey(name)
  return Object.entries(group).find(([entry]) => speakerKey(entry) === key)?.[1] ?? null
}

export type SearchModeLabel = 'COMPLET' | 'SECTIONS' | 'EXTRAIT'

export function searchModeLabel(element: SelectedElement): SearchModeLabel {
  if (element.sections_chosen) return 'SECTIONS'
  return element.mode === 'full' ? 'COMPLET' : 'EXTRAIT'
}

/** Type d'une fiche choisie, avec l'accord de sa raison. */
const TYPE_NOUNS: Record<string, { label: string; feminine: boolean }> = {
  characters: { label: 'Personnage', feminine: false },
  locations: { label: 'Lieu', feminine: false },
  items: { label: 'Objet', feminine: false },
  species: { label: 'Espèce', feminine: true },
  communities: { label: 'Communauté', feminine: true },
  quests: { label: 'Quête', feminine: true },
  dialogues_examples: { label: 'Exemple de dialogue', feminine: false },
  narrative_structures: { label: 'Structure narrative', feminine: true },
  chapters: { label: 'Chapitre', feminine: false },
  scenes: { label: 'Scène', feminine: true },
  flags: { label: 'Flag', feminine: false },
  game_design: { label: 'Règle du jeu', feminine: true },
  core_system: { label: 'Règle du jeu', feminine: true },
  game_systems: { label: 'Règle du jeu', feminine: true },
}

/** Fiche de la recherche que cite le passage : « Lié à X » plutôt que « Lié à une autre fiche ». */
function relatedName(search: SceneGddSearch, element: SelectedElement): string | null {
  const proof = speakerKey(element.justification.proof ?? '')
  if (!proof) return null
  let best: string | null = null
  for (const group of Object.values(search.elements)) {
    for (const [name, other] of Object.entries(group)) {
      if (other.id === element.id || name === other.id) continue
      if (proof.includes(speakerKey(name)) && name.length > (best?.length ?? 0)) best = name
    }
  }
  return best
}

/** « Espèce · Citée dans le brief », « Flag · Lié à Grish T'vok ». */
export function chosenReason(search: SceneGddSearch, type: string, element: SelectedElement): string {
  const { label, feminine } = TYPE_NOUNS[type] ?? { label: 'Fiche', feminine: true }
  const e = feminine ? 'e' : ''
  switch (element.justification.reason) {
    case 'mentioned_explicitly':
      return `${label} · Cité${e} dans ${search.start.brief.trim() ? 'le brief' : 'les premières répliques'}`
    case 'related_to_selection':
      return `${label} · Lié${e} à ${relatedName(search, element) ?? 'une autre fiche de la scène'}`
    case 'system_rule':
      return `${label} · Utile aux mécaniques de la scène`
    default:
      return `${label} · Déduit${e} de la scène`
  }
}
