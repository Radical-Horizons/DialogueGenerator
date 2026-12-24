/**
 * Catalogue GDD lu par la fiche de scène : les cinq catégories qu'une mention peut citer,
 * réduites à ce qui les identifie (`Nom`, `notion_page_id`, `values.Alias`) ; la fiche entière
 * se demande à l'ouverture de son aperçu. À part, les catégories narratives, lues seulement
 * quand l'auteur ajoute une fiche.
 */
import { create } from 'zustand'
import * as contextAPI from '../api/context'
import type { GddCatalogEntry } from '../utils/gddEntityNames'
import { NARRATIVE_CATEGORIES, type MentionCategory, type NarrativeCategory } from '../utils/sceneSheet'

interface SceneCatalogState extends Record<NarrativeCategory, GddCatalogEntry[]> {
  characters: GddCatalogEntry[]
  places: GddCatalogEntry[]
  items: GddCatalogEntry[]
  species: GddCatalogEntry[]
  communities: GddCatalogEntry[]
  /** Révision GDD chargée ; `null` tant qu'aucun chargement complet n'a réussi. */
  loadedRevision: number | null
  load: (revision: number) => Promise<void>
  /** Révision GDD des structures, chapitres et scènes ; `null` tant qu'ils n'ont pas été lus. */
  narrativeRevision: number | null
  loadNarrative: (revision: number) => Promise<void>
}

let inFlightRevision: number | null = null
let inFlightNarrativeRevision: number | null = null

const INDEX = { fields: 'index' } as const

export const useSceneCatalogStore = create<SceneCatalogState>((set, get) => ({
  characters: [],
  places: [],
  items: [],
  species: [],
  communities: [],
  loadedRevision: null,
  load: async (revision) => {
    if (get().loadedRevision === revision || inFlightRevision === revision) return
    inFlightRevision = revision
    const lists: Array<[keyof SceneCatalogState, () => Promise<GddCatalogEntry[]>]> = [
      ['characters', async () => (await contextAPI.listCharacters(INDEX)).characters],
      ['places', async () => (await contextAPI.listLocations(INDEX)).locations],
      ['items', async () => (await contextAPI.listItems(INDEX)).items],
      ['species', async () => (await contextAPI.listSpecies(INDEX)).species],
      ['communities', async () => (await contextAPI.listCommunities(INDEX)).communities],
    ]
    // Une catégorie indisponible n'emporte pas les autres.
    const results = await Promise.allSettled(
      lists.map(async ([key, fetch]) => set({ [key]: await fetch() })),
    )
    inFlightRevision = null
    const failure = results.find((result) => result.status === 'rejected')
    if (failure) {
      console.warn('[SceneSheet] Catalogue GDD incomplet:', failure.reason)
    } else {
      set({ loadedRevision: revision })
    }
  },
  narrative_structures: [],
  chapters: [],
  scenes: [],
  narrativeRevision: null,
  loadNarrative: async (revision) => {
    if (get().narrativeRevision === revision || inFlightNarrativeRevision === revision) return
    inFlightNarrativeRevision = revision
    try {
      const { items } = await contextAPI.listNarrativeContexts()
      const lists = NARRATIVE_CATEGORIES.map((category) => [category, items.filter((item) => item.category === category)])
      set({ ...Object.fromEntries(lists), narrativeRevision: revision })
    } catch (error) {
      console.warn('[SceneSheet] Structures, chapitres et scènes du GDD illisibles:', error)
    } finally {
      inFlightNarrativeRevision = null
    }
  },
}))

/** Catalogue par catégorie de fiche liée (`ContextSelection`). */
export function mentionCatalogs(
  state: Pick<SceneCatalogState, 'characters' | 'places' | 'items' | 'species' | 'communities'>,
): Record<MentionCategory, GddCatalogEntry[]> {
  return {
    characters: state.characters,
    locations: state.places,
    items: state.items,
    species: state.species,
    communities: state.communities,
  }
}

/** Tous les noms citables dans un brief. */
export function mentionNames(state: Parameters<typeof mentionCatalogs>[0]): string[] {
  return Object.values(mentionCatalogs(state)).flatMap((entries) =>
    entries.map((entry) => entry.name),
  )
}
