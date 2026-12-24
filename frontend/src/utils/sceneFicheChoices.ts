/**
 * Choix de l'auteur sur les fiches d'une scène (story 15.5) : en COMPLET, gardées, écartées.
 *
 * Une fiche vit à un seul endroit de la fiche de scène : `gddSearch.elements`, `gddKept` ou
 * `gddDropped`. Aucun de ces gestes n'appelle le modèle. Fonctions pures.
 */
import type {
  ElementsByType,
  GddSearchSelection,
  SceneGddSearch,
  SearchChanges,
  SelectedElement,
} from '../types/sceneSearch'
import { speakerKey } from './sceneDramatis'
import { chosenReason, isImposed, pageKey, sceneGddSearch, sentElements, withSceneGddSearch } from './sceneSearch'
import type { SceneSheet } from './sceneSheet'

type Elements = ElementsByType<SelectedElement>

export interface FicheEntry {
  type: string
  name: string
  element: SelectedElement
}

function isElement(value: unknown): value is SelectedElement {
  const element = value as Partial<SelectedElement> | null
  return (
    typeof element === 'object' &&
    element !== null &&
    typeof element.id === 'string' &&
    typeof element.justification?.reason === 'string' &&
    Array.isArray(element.sections)
  )
}

/** Fiches d'un champ de la fiche de scène ; tout ce qui y est illisible est ignoré. */
function readElements(raw: unknown): Elements {
  const read: Elements = {}
  if (!raw || typeof raw !== 'object') return read
  for (const [type, group] of Object.entries(raw)) {
    const fiches = Object.entries(group && typeof group === 'object' ? group : {}).filter(([, value]) => isElement(value))
    if (fiches.length > 0) read[type] = Object.fromEntries(fiches) as Record<string, SelectedElement>
  }
  return read
}

export function sceneKeptFiches(sheet: SceneSheet | null | undefined): Elements {
  return readElements(sheet?.gddKept)
}

export function sceneDroppedFiches(sheet: SceneSheet | null | undefined): Elements {
  return readElements(sheet?.gddDropped)
}

function fullIds(sheet: SceneSheet): string[] {
  return Array.isArray(sheet.gddFull) ? sheet.gddFull.filter((id): id is string => typeof id === 'string') : []
}

export function listFiches(elements: Elements): FicheEntry[] {
  return Object.entries(elements).flatMap(([type, group]) =>
    Object.entries(group).map(([key, element]) => ({ type, name: element.name ?? key, element })),
  )
}

function idsOf(elements: Elements): Set<string> {
  return new Set(listFiches(elements).map(({ element }) => pageKey(element.id)))
}

/** Range une fiche ; un homonyme déjà présent sous ce nom la fait ranger sous son id. */
function put(elements: Elements, type: string, name: string, element: SelectedElement): Elements {
  const group = elements[type] ?? {}
  const taken = group[name] !== undefined && pageKey(group[name].id) !== pageKey(element.id)
  return { ...elements, [type]: { ...group, ...(taken ? { [element.id]: { ...element, name } } : { [name]: element }) } }
}

function filterFiches(elements: Elements, keep: (fiche: FicheEntry) => boolean): Elements {
  const kept: Elements = {}
  for (const [type, group] of Object.entries(elements)) {
    const fiches = Object.entries(group).filter(([key, element]) => keep({ type, name: element.name ?? key, element }))
    if (fiches.length > 0) kept[type] = Object.fromEntries(fiches)
  }
  return kept
}

function without(elements: Elements, id: string): Elements {
  return filterFiches(elements, ({ element }) => pageKey(element.id) !== pageKey(id))
}

function findById(elements: Elements, id: string): FicheEntry | undefined {
  return listFiches(elements).find(({ element }) => pageKey(element.id) === pageKey(id))
}

/** Champ absent quand il est vide : une scène sans choix garde la fiche d'avant. */
function withField(sheet: SceneSheet, field: 'gddKept' | 'gddDropped' | 'gddFull', value: Elements | string[]): SceneSheet {
  const next: SceneSheet = { ...sheet }
  if ((Array.isArray(value) ? value : Object.keys(value)).length === 0) delete next[field]
  else (next as Record<string, unknown>)[field] = value
  return next
}

function withSearchElements(sheet: SceneSheet, change: (elements: Elements) => Elements): SceneSheet {
  const search = sceneGddSearch(sheet)
  return search ? withSceneGddSearch(sheet, { ...search, elements: change(search.elements) }) : sheet
}

/** Fiches jointes à la scène : les gardées, puis celles de la recherche. */
export function joinedFiches(sheet: SceneSheet): Elements {
  let joined = sceneKeptFiches(sheet)
  for (const [type, group] of Object.entries(sceneGddSearch(sheet)?.elements ?? {})) {
    for (const [key, element] of Object.entries(group)) joined = put(joined, type, element.name ?? key, element)
  }
  return joined
}

/** Raison d'une fiche jointe, figée en texte dès que l'auteur la garde ou l'écarte. */
export function joinedReason(sheet: SceneSheet, type: string, element: SelectedElement): string {
  return element.reasonLabel ?? chosenReason({ elements: joinedFiches(sheet), start: sceneGddSearch(sheet)?.start }, type, element)
}

/** `context_selections.gdd_search` ; `null` sans recherche ni fiche gardée : la clé est alors absente. */
export function sentSceneFiches(sheet: SceneSheet): GddSearchSelection | null {
  const searched = sceneGddSearch(sheet) !== null
  if (!searched && listFiches(sceneKeptFiches(sheet)).length === 0) return null
  const full = fullIds(sheet)
  return {
    selected_elements: sentElements(joinedFiches(sheet)),
    ...(full.length > 0 ? { full_ids: full } : {}),
    ...(searched ? {} : { searched: false }),
  }
}

export function isFullFiche(sheet: SceneSheet, id: string): boolean {
  return fullIds(sheet).some((full) => pageKey(full) === pageKey(id))
}

export function setFullFiche(sheet: SceneSheet, id: string, full: boolean): SceneSheet {
  const others = fullIds(sheet).filter((other) => pageKey(other) !== pageKey(id))
  return withField(sheet, 'gddFull', full ? [...others, id] : others)
}

export function keepFiche(sheet: SceneSheet, id: string): SceneSheet {
  const fiche = findById(sceneGddSearch(sheet)?.elements ?? {}, id)
  if (!fiche) return sheet
  const { type, name, element } = fiche
  const kept = put(sceneKeptFiches(sheet), type, name, { ...element, reasonLabel: joinedReason(sheet, type, element) })
  return withField(withSearchElements(sheet, (elements) => without(elements, id)), 'gddKept', kept)
}

/** Elle reste jusqu'à la recherche suivante ; sans recherche, rien ne la tient plus : elle part. */
export function unkeepFiche(sheet: SceneSheet, id: string): SceneSheet {
  const kept = sceneKeptFiches(sheet)
  const fiche = findById(kept, id)
  if (!fiche) return sheet
  const next = withField(sheet, 'gddKept', without(kept, id))
  return sceneGddSearch(sheet)
    ? withSearchElements(next, (elements) => put(elements, fiche.type, fiche.name, fiche.element))
    : setFullFiche(next, id, false)
}

export function dropFiche(sheet: SceneSheet, id: string): SceneSheet {
  const fiche = findById(joinedFiches(sheet), id)
  if (!fiche) return sheet
  const { type, name, element } = fiche
  const dropped = put(sceneDroppedFiches(sheet), type, name, { ...element, reasonLabel: joinedReason(sheet, type, element) })
  let next = withSearchElements(sheet, (elements) => without(elements, id))
  next = withField(next, 'gddKept', without(sceneKeptFiches(sheet), id))
  return withField(setFullFiche(next, id, false), 'gddDropped', dropped)
}

/** « retirer » une fiche que le GDD n'a plus : rien à écarter, la recherche ne la trouvera pas. */
export function removeLostFiche(sheet: SceneSheet, id: string): SceneSheet {
  const next = withSearchElements(sheet, (elements) => without(elements, id))
  return setFullFiche(withField(next, 'gddKept', without(sceneKeptFiches(sheet), id)), id, false)
}

/**
 * Fiches jointes que le GDD n'a plus (`missing` : ids en `pageKey`). Une fiche imposée ou tenue par
 * l'auteur suit ses propres règles : sa perte ne se signale pas ici.
 */
export function lostFiches(sheet: SceneSheet, missing: ReadonlySet<string>): FicheEntry[] {
  if (missing.size === 0) return []
  const held = heldByAuthor(sheet)
  return listFiches(joinedFiches(sheet)).filter(
    (fiche) => missing.has(pageKey(fiche.element.id)) && !isImposed(fiche.element) && !held(fiche),
  )
}

/** Une fiche remise est gardée, avec les sections qu'elle avait. */
export function restoreFiche(sheet: SceneSheet, id: string): SceneSheet {
  const dropped = sceneDroppedFiches(sheet)
  const fiche = findById(dropped, id)
  if (!fiche) return sheet
  const next = withField(sheet, 'gddDropped', without(dropped, id))
  return withField(next, 'gddKept', put(sceneKeptFiches(sheet), fiche.type, fiche.name, fiche.element))
}

/** La fiche est-elle tenue par l'auteur : PNJ, PJ, lieu ou fiche liée ? Par id, sinon type et nom. */
function heldByAuthor(sheet: SceneSheet): (fiche: FicheEntry) => boolean {
  const held = [
    ...sheet.npcs.map((npc) => ({ type: 'characters', name: npc.name, id: npc.entryId })),
    ...(sheet.pc ? [{ type: 'characters', name: sheet.pc.name, id: sheet.pc.entryId }] : []),
    // Un lieu libre n'a pas de fiche : celle qui porte son nom n'est pas envoyée par la scène.
    ...(sheet.place?.entryId ? [{ type: 'locations', name: sheet.place.name, id: sheet.place.entryId }] : []),
    ...sheet.linkedEntries.map((entry) => ({ type: entry.category, name: entry.name, id: entry.entryId })),
  ]
  return ({ type, name, element }) =>
    held.some((ref) =>
      ref.id ? pageKey(ref.id) === pageKey(element.id) : ref.type === type && speakerKey(ref.name) === speakerKey(name),
    )
}

/** Sans recherche, COMPLET ne vaut que pour une fiche gardée : un autre id attendrait la suivante. */
function withLiveFull(sheet: SceneSheet): SceneSheet {
  if (!sheet.gddFull || sceneGddSearch(sheet)) return sheet
  const kept = idsOf(sceneKeptFiches(sheet))
  return withField(sheet, 'gddFull', fullIds(sheet).filter((id) => kept.has(pageKey(id))))
}

/** Une fiche que l'auteur met lui-même dans la scène n'est plus ni gardée ni écartée. */
export function cleanFicheChoices(sheet: SceneSheet): SceneSheet {
  if (!sheet.gddKept && !sheet.gddDropped && !sheet.gddFull) return sheet
  const held = heldByAuthor(sheet)
  const free = (elements: Elements) => filterFiches(elements, (fiche) => !held(fiche))
  const next = withField(
    withField(sheet, 'gddKept', free(sceneKeptFiches(sheet))),
    'gddDropped',
    free(sceneDroppedFiches(sheet)),
  )
  return withLiveFull(next)
}

/**
 * Fiches liées depuis la recherche précédente et montrées COMPLET : la recherche suivante les
 * impose en extrait, l'auteur les a vues entières.
 */
function linkedInFull(sheet: SceneSheet, previous: SceneGddSearch, found: Elements): string[] {
  const imposedBefore = listFiches(previous.elements).filter(({ element }) => isImposed(element))
  const now = listFiches(found)
  return sheet.linkedEntries.flatMap((entry) => {
    if (entry.mode !== 'full') return []
    const same = (fiche: FicheEntry) =>
      entry.entryId
        ? pageKey(fiche.element.id) === pageKey(entry.entryId)
        : fiche.type === entry.category && speakerKey(fiche.name) === speakerKey(entry.name)
    if (imposedBefore.some(same)) return []
    const id = entry.entryId ?? now.find(same)?.element.id
    return id ? [id] : []
  })
}

/** Fiches choisies ajoutées et parties d'une recherche à l'autre, hors celles que l'auteur a réglées. */
function changesBetween(sheet: SceneSheet, previous: Elements, found: Elements): SearchChanges {
  const settled = new Set([...idsOf(sceneKeptFiches(sheet)), ...idsOf(sceneDroppedFiches(sheet))])
  const held = heldByAuthor(sheet)
  const chosen = (elements: Elements) =>
    listFiches(elements).filter(
      (fiche) => !isImposed(fiche.element) && !settled.has(pageKey(fiche.element.id)) && !held(fiche),
    )
  const missingFrom = (others: FicheEntry[]) => {
    const ids = new Set(others.map(({ element }) => pageKey(element.id)))
    return ({ element }: FicheEntry) => !ids.has(pageKey(element.id))
  }
  const before = chosen(previous)
  const after = chosen(found)
  return {
    added: after.filter(missingFrom(before)).map(({ name }) => name),
    removed: before.filter(missingFrom(after)).map(({ name }) => name),
  }
}

/**
 * Fiche gardée au lancement et lâchée depuis : la recherche l'a imposée pour l'auteur, qui ne la
 * tient plus. Elle redevient la fiche choisie d'avant, sinon elle ne partirait plus.
 */
function releasedAsBefore(sheet: SceneSheet, previous: Elements, found: Elements): Elements {
  const held = heldByAuthor(sheet)
  const before = listFiches(previous).filter(({ element }) => !isImposed(element))
  let elements = found
  for (const [type, group] of Object.entries(found)) {
    for (const [key, element] of Object.entries(group)) {
      if (!isImposed(element) || held({ type, name: element.name ?? key, element })) continue
      const old = before.find((fiche) => pageKey(fiche.element.id) === pageKey(element.id))
      if (old) elements = { ...elements, [type]: { ...elements[type], [key]: { ...element, ...old.element } } }
    }
  }
  return elements
}

/**
 * Pose un résultat : les gardées ne bougent pas, les écartées n'entrent pas, le bilan compare.
 * `lostIds` : gardées introuvables au lancement, que la recherche n'a pas imposées ; elles partent.
 */
export function withNewSearch(current: SceneSheet, search: SceneGddSearch, lostIds: readonly string[] = []): SceneSheet {
  const sheet = lostIds.reduce(
    (next, id) => (findById(sceneKeptFiches(next), id) ? removeLostFiche(next, id) : next),
    current,
  )
  const previous = sceneGddSearch(sheet)
  const settled = new Set([...idsOf(sceneKeptFiches(sheet)), ...idsOf(sceneDroppedFiches(sheet))])
  const found = previous ? releasedAsBefore(sheet, previous.elements, search.elements) : search.elements
  const elements = filterFiches(found, ({ element }) => !settled.has(pageKey(element.id)))
  const posed = withSceneGddSearch(sheet, {
    ...search,
    elements,
    ...(previous ? { changes: changesBetween(sheet, previous.elements, found) } : {}),
  })
  if (!previous) return posed
  return linkedInFull(sheet, previous, found).reduce((next, id) => setFullFiche(next, id, true), posed)
}

/** « Effacer » : contexte d'une scène sans recherche, plus les fiches gardées, avec leur COMPLET. */
export function withoutSearch(sheet: SceneSheet): SceneSheet {
  return withLiveFull(withSceneGddSearch(sheet, null))
}
