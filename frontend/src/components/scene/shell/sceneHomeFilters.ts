/**
 * Barre « Filtrer et trier » de l'Accueil (story 20.26 lot B, board `Bibliotheque`) : filtrage
 * pur du listing déjà chargé. Recherche (accents et casse ignorés), collection, personnage,
 * puces ÉTAT, date et auteur se cumulent ; la recherche plein texte du serveur ajoute ses ids.
 */
import type { UnityDialogueMetadata } from '../../../types/api'
import { matchesDialogueDatePeriod, type DialogueDatePeriod } from '../../../utils/dialogueListFilters'
import type { PersistedDialogueListSortType } from '../../../utils/dialogueListSort'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { speakerKey } from '../../../utils/sceneSheet'
import { groupThousands } from '../../../utils/scriptPath'

export interface SceneHomeFilters {
  query: string
  collectionId: string | null
  /** `speakerKey` du personnage choisi. */
  character: string | null
  pending: boolean
  openSlots: boolean
  datePeriod: DialogueDatePeriod
  authorId: string | null
}

export const EMPTY_SCENE_HOME_FILTERS: SceneHomeFilters = {
  query: '',
  collectionId: null,
  character: null,
  pending: false,
  openSlots: false,
  datePeriod: 'all',
  authorId: null,
}

/** Ordre du menu Tri. */
export const SCENE_HOME_SORT_LABELS: ReadonlyArray<[PersistedDialogueListSortType, string]> = [
  ['date-desc', "récentes d'abord"],
  ['date-asc', "anciennes d'abord"],
  ['name-asc', 'titre A → Z'],
  ['name-desc', 'titre Z → A'],
  ['size-desc', 'plus longues'],
  ['size-asc', 'plus courtes'],
]

export function sceneHomeSortLabel(sort: PersistedDialogueListSortType): string {
  return SCENE_HOME_SORT_LABELS.find(([value]) => value === sort)?.[1] ?? SCENE_HOME_SORT_LABELS[0][1]
}

/** Minuscules sans accents, ligatures œ / æ dépliées, apostrophes typographiques ramenées à `'`, espaces réduits. */
export function normalizeSceneSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function sceneNames(scene: UnityDialogueMetadata): string[] {
  const names = [...(scene.cast ?? []).map((member) => member.name), ...(scene.speakers ?? [])]
  return names.filter((name): name is string => typeof name === 'string' && name.trim() !== '')
}

function sceneHaystack(scene: UnityDialogueMetadata): string {
  return normalizeSceneSearch(
    [getDialogueDisplayTitle(scene), scene.excerpt ?? '', ...sceneNames(scene), scene.search_text ?? ''].join('\n'),
  )
}

export interface SceneHomeFilterContext {
  /** Ids (normalisés) rendus par la recherche plein texte pour la requête en cours ; `null` sans réponse. */
  searchIds?: ReadonlySet<string> | null
  /** Membres (normalisés) de la collection active ; `null` : collection inconnue, filtre ignoré. */
  collectionMembers?: ReadonlySet<string> | null
}

export function sceneCharacterKeys(scene: UnityDialogueMetadata): Set<string> {
  return new Set(sceneNames(scene).map((name) => speakerKey(name)))
}

/** Toutes les conditions actives (ET) ; la recherche passe si le texte local ou le serveur trouve la scène. */
export function filterScenes(
  scenes: readonly UnityDialogueMetadata[],
  filters: SceneHomeFilters,
  context: SceneHomeFilterContext = {},
): UnityDialogueMetadata[] {
  const query = normalizeSceneSearch(filters.query)
  const { searchIds = null, collectionMembers = null } = context
  return scenes.filter((scene) => {
    const key = normalizeDialogueFilenameKey(scene.filename)
    if (query && !sceneHaystack(scene).includes(query) && !searchIds?.has(key)) return false
    if (filters.collectionId && collectionMembers && !collectionMembers.has(key)) return false
    if (filters.character && !sceneCharacterKeys(scene).has(filters.character)) return false
    if (filters.pending && !((scene.pending_count ?? 0) > 0)) return false
    if (filters.openSlots && !((scene.open_slot_count ?? 0) > 0)) return false
    if (filters.datePeriod !== 'all' && !matchesDialogueDatePeriod(scene.created_at ?? scene.modified_time, filters.datePeriod)) {
      return false
    }
    if (filters.authorId && scene.owner_id !== filters.authorId) return false
    return true
  })
}

export interface SceneHomeOption {
  value: string
  label: string
}

function byLabel(a: SceneHomeOption, b: SceneHomeOption): number {
  return a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })
}

/** Personnages de la distribution et des locuteurs, un par `speakerKey` (première graphie). */
export function sceneCharacterOptions(scenes: readonly UnityDialogueMetadata[]): SceneHomeOption[] {
  const byKey = new Map<string, string>()
  for (const scene of scenes) {
    for (const name of sceneNames(scene)) {
      const key = speakerKey(name)
      if (key && !byKey.has(key)) byKey.set(key, name.trim())
    }
  }
  return [...byKey.entries()].map(([value, label]) => ({ value, label })).sort(byLabel)
}

/** Auteurs (`owner_id`), nom d'utilisateur sinon l'id, comme la liste des dialogues. */
export function sceneAuthorOptions(scenes: readonly UnityDialogueMetadata[]): SceneHomeOption[] {
  const byId = new Map<string, string>()
  for (const scene of scenes) {
    if (scene.owner_id) byId.set(scene.owner_id, scene.owner_username || scene.owner_id)
  }
  return [...byId.entries()].map(([value, label]) => ({ value, label })).sort(byLabel)
}

/** Comptes des puces ÉTAT, sur toute la liste. */
export function sceneStateCounts(scenes: readonly UnityDialogueMetadata[]): { pending: number; openSlots: number } {
  return {
    pending: scenes.filter((s) => (s.pending_count ?? 0) > 0).length,
    openSlots: scenes.filter((s) => (s.open_slot_count ?? 0) > 0).length,
  }
}

/** Filtres derrière « Plus ▾ » (date, auteur) qui sont actifs. */
export function moreFiltersCount(filters: SceneHomeFilters): number {
  return (filters.datePeriod !== 'all' ? 1 : 0) + (filters.authorId ? 1 : 0)
}

/** Vrai dès qu'un filtre ou la recherche réduit la liste (le tri n'en est pas un). */
export function hasActiveSceneFilters(filters: SceneHomeFilters): boolean {
  return (Object.keys(EMPTY_SCENE_HOME_FILTERS) as Array<keyof SceneHomeFilters>).some((key) => {
    const value = filters[key]
    return (typeof value === 'string' ? value.trim() : value) !== EMPTY_SCENE_HOME_FILTERS[key]
  })
}

/** Pied de l'Accueil : « TOUTES LES SCÈNES AFFICHÉES » ou « n SUR N AFFICHÉES ». */
export function sceneHomeShownLabel(shown: number, total: number): string {
  return shown >= total ? 'TOUTES LES SCÈNES AFFICHÉES' : `${groupThousands(shown)} SUR ${groupThousands(total)} AFFICHÉES`
}

export interface SceneHomeAvailable {
  /** `null` : listage des collections pas encore lu ; en échec, liste vide. */
  collectionIds: readonly string[] | null
  characters: readonly string[]
  authors: readonly string[]
}

/**
 * Lève un filtre dont la valeur a disparu (collection supprimée ailleurs, personnage ou auteur
 * absent du listing) ; renvoie `null` si rien ne change.
 */
export function liftVanishedFilters(filters: SceneHomeFilters, available: SceneHomeAvailable): Partial<SceneHomeFilters> | null {
  const patch: Partial<SceneHomeFilters> = {}
  if (filters.collectionId && available.collectionIds && !available.collectionIds.includes(filters.collectionId)) {
    patch.collectionId = null
  }
  if (filters.character && !available.characters.includes(filters.character)) patch.character = null
  if (filters.authorId && !available.authors.includes(filters.authorId)) patch.authorId = null
  return Object.keys(patch).length > 0 ? patch : null
}
