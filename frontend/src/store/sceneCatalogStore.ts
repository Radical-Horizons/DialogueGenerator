/**
 * Catalogue GDD lu par la fiche de scène : les cinq catégories qu'une mention peut citer,
 * réduites à ce qui les identifie (`Nom`, `notion_page_id`, `values.Alias`) ; la fiche entière
 * se demande à l'ouverture de son aperçu. À part, les catégories narratives, lues seulement
 * quand l'auteur ajoute une fiche. Un échec reste ici jusqu'à une lecture réussie :
 * `CatalogFailureNotice` nomme les fiches qui manquent.
 */
import { create } from 'zustand'
import * as contextAPI from '../api/context'
import type { GddCatalogEntry } from '../utils/gddEntityNames'
import { NARRATIVE_CATEGORIES, type MentionCategory, type NarrativeCategory } from '../utils/sceneSheet'

export type CatalogKey = 'characters' | 'places' | 'items' | 'species' | 'communities'

interface SceneCatalogState extends Record<NarrativeCategory, GddCatalogEntry[]> {
  characters: GddCatalogEntry[]
  places: GddCatalogEntry[]
  items: GddCatalogEntry[]
  species: GddCatalogEntry[]
  communities: GddCatalogEntry[]
  /** Erreur de chaque catégorie non lue ; gardée pendant le réessai. */
  failures: Partial<Record<CatalogKey, unknown>>
  /** Révision en cours de lecture ; `null` au repos. */
  loadingRevision: number | null
  /** Révision GDD chargée ; `null` tant qu'aucun chargement complet n'a réussi. */
  loadedRevision: number | null
  load: (revision: number) => Promise<void>
  /** Révision GDD des structures, chapitres et scènes ; `null` tant qu'ils n'ont pas été lus. */
  narrativeRevision: number | null
  /** Erreur de leur lecture ; gardée pendant le réessai. */
  narrativeFailure: unknown
  loadingNarrativeRevision: number | null
  loadNarrative: (revision: number) => Promise<void>
}

const INDEX = { fields: 'index' } as const

const CATALOGS: Array<[CatalogKey, () => Promise<GddCatalogEntry[]>]> = [
  ['characters', async () => (await contextAPI.listCharacters(INDEX)).characters],
  ['places', async () => (await contextAPI.listLocations(INDEX)).locations],
  ['items', async () => (await contextAPI.listItems(INDEX)).items],
  ['species', async () => (await contextAPI.listSpecies(INDEX)).species],
  ['communities', async () => (await contextAPI.listCommunities(INDEX)).communities],
]

export const useSceneCatalogStore = create<SceneCatalogState>((set, get) => ({
  characters: [],
  places: [],
  items: [],
  species: [],
  communities: [],
  failures: {},
  loadingRevision: null,
  loadedRevision: null,
  load: async (revision) => {
    if (get().loadedRevision === revision || get().loadingRevision === revision) return
    set({ loadingRevision: revision })
    // GDD changé pendant la lecture : la suivante a pris le relais, celle-ci n'écrit plus rien.
    const isCurrent = () => get().loadingRevision === revision
    const failures: SceneCatalogState['failures'] = {}
    // Une catégorie indisponible n'emporte pas les autres.
    await Promise.all(
      CATALOGS.map(async ([key, fetch]) => {
        try {
          const entries = await fetch()
          if (isCurrent()) set({ [key]: entries })
        } catch (error) {
          failures[key] = error
        }
      }),
    )
    if (!isCurrent()) return
    const complete = Object.keys(failures).length === 0
    set({ failures, loadingRevision: null, ...(complete && { loadedRevision: revision }) })
  },
  narrative_structures: [],
  chapters: [],
  scenes: [],
  narrativeRevision: null,
  narrativeFailure: null,
  loadingNarrativeRevision: null,
  loadNarrative: async (revision) => {
    if (get().narrativeRevision === revision || get().loadingNarrativeRevision === revision) return
    set({ loadingNarrativeRevision: revision })
    const isCurrent = () => get().loadingNarrativeRevision === revision
    try {
      const { items } = await contextAPI.listNarrativeContexts()
      const lists = NARRATIVE_CATEGORIES.map((category) => [category, items.filter((item) => item.category === category)])
      if (!isCurrent()) return
      set({
        ...Object.fromEntries(lists),
        narrativeRevision: revision,
        narrativeFailure: null,
        loadingNarrativeRevision: null,
      })
    } catch (error) {
      if (isCurrent()) set({ narrativeFailure: error, loadingNarrativeRevision: null })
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
