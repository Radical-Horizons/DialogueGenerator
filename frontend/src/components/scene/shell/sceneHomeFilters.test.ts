/**
 * Filtrage pur de l'Accueil (story 20.26 lot B) : matrice d'entrée de la spec.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UnityDialogueMetadata } from '../../../types/api'
import {
  EMPTY_SCENE_HOME_FILTERS,
  filterScenes,
  liftVanishedFilters,
  moreFiltersCount,
  normalizeSceneSearch,
  sceneAuthorOptions,
  sceneCharacterOptions,
  sceneHomeShownLabel,
  sceneHomeSortLabel,
  sceneStateCounts,
  type SceneHomeFilters,
} from './sceneHomeFilters'

const scene = (filename: string, extra: Partial<UnityDialogueMetadata> = {}): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time: '2026-12-01T09:00:00',
  title: filename,
  ...extra,
})

const filters = (patch: Partial<SceneHomeFilters>): SceneHomeFilters => ({ ...EMPTY_SCENE_HOME_FILTERS, ...patch })
const names = (list: UnityDialogueMetadata[]) => list.map((s) => s.filename)

afterEach(() => {
  vi.useRealTimers()
})

describe('sceneHomeFilters', () => {
  const ETHEREE = scene('seuil.json', { cast: [{ name: "L’Éthérée", role: 'pc' }], pending_count: 2, open_slot_count: 4 })
  const KORGA = scene('korga.json', { speakers: ['Korga'], search_text: 'la voute cache un vide', open_slot_count: 1 })
  const FORGE = scene('forge.json', { excerpt: 'Ah. Une présence.', pending_count: 1, owner_id: 'u2', owner_username: 'zoe' })
  const ALL = [ETHEREE, KORGA, FORGE]

  it('normalisation : accents, casse, apostrophes typographiques, espaces', () => {
    expect(normalizeSceneSearch("  L’ÉTHÉRÉE   arrive ")).toBe("l'etheree arrive")
  })

  it('ligatures : « coeur » trouve « Cœur », « aether » trouve « Æther »', () => {
    expect(normalizeSceneSearch('Cœur ÆTHER')).toBe('coeur aether')
    const list = [scene('coeur.json', { title: 'Le Cœur de l’Æther' })]
    expect(names(filterScenes(list, filters({ query: "coeur de l'aether" })))).toEqual(['coeur.json'])
  })

  it('recherche accentuée « eth » : la distribution trouve L’Éthérée', () => {
    expect(names(filterScenes(ALL, filters({ query: 'eth' })))).toEqual(['seuil.json'])
    expect(names(filterScenes(ALL, filters({ query: "l'éth" })))).toEqual(['seuil.json'])
  })

  it('recherche : extrait, locuteurs, `search_text`', () => {
    expect(names(filterScenes(ALL, filters({ query: 'PRESENCE' })))).toEqual(['forge.json'])
    expect(names(filterScenes(ALL, filters({ query: 'korga' })))).toEqual(['korga.json'])
    expect(names(filterScenes(ALL, filters({ query: 'voûte' })))).toEqual(['korga.json'])
  })

  it('recherche : une scène passe si le texte local ou la recherche plein texte la trouve', () => {
    const searchIds = new Set(['forge'])
    expect(names(filterScenes(ALL, filters({ query: 'enclume' }), { searchIds })).sort()).toEqual(['forge.json'])
    expect(names(filterScenes(ALL, filters({ query: 'korga' }), { searchIds }))).toEqual(['korga.json', 'forge.json'])
    expect(names(filterScenes(ALL, filters({ query: 'enclume' }), { searchIds: null }))).toEqual([])
  })

  it('puces cumulées : les scènes qui ont les deux', () => {
    expect(names(filterScenes(ALL, filters({ pending: true })))).toEqual(['seuil.json', 'forge.json'])
    expect(names(filterScenes(ALL, filters({ pending: true, openSlots: true })))).toEqual(['seuil.json'])
    expect(sceneStateCounts(ALL)).toEqual({ pending: 2, openSlots: 2 })
  })

  it('collection : membres comparés par id normalisé ; collection inconnue ignorée', () => {
    const collectionMembers = new Set(['korga'])
    expect(names(filterScenes(ALL, filters({ collectionId: 'c1' }), { collectionMembers }))).toEqual(['korga.json'])
    expect(names(filterScenes(ALL, filters({ collectionId: 'c1' }), { collectionMembers: null }))).toHaveLength(3)
  })

  it('personnage, date (`created_at`, sinon `modified_time`) et auteur', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0))
    const recent = scene('recent.json', { created_at: '2026-12-11T08:00:00', modified_time: '2025-01-01T00:00:00' })
    const old = scene('old.json', { modified_time: '2025-01-01T00:00:00' })
    expect(names(filterScenes([recent, old], filters({ datePeriod: 'today' })))).toEqual(['recent.json'])
    expect(names(filterScenes(ALL, filters({ character: 'l\'etheree' })))).toEqual(['seuil.json'])
    expect(names(filterScenes(ALL, filters({ authorId: 'u2' })))).toEqual(['forge.json'])
  })

  it('options Personnage : distribution et locuteurs, dédoublonnés par `speakerKey`, triés', () => {
    const options = sceneCharacterOptions([
      ...ALL,
      scene('b.json', { speakers: ['Uresaïr', 'uresair ', "L'Éthérée"] }),
    ])
    expect(options.map((o) => o.label)).toEqual(['Korga', "L’Éthérée", 'Uresaïr'])
    expect(options.map((o) => o.value)).toEqual(['korga', "l'etheree", 'uresair'])
  })

  it('options Auteur : nom d’utilisateur, sinon l’id', () => {
    expect(sceneAuthorOptions([...ALL, scene('x.json', { owner_id: 'u9' })])).toEqual([
      { value: 'u9', label: 'u9' },
      { value: 'u2', label: 'zoe' },
    ])
  })

  it('pied : toutes affichées, ou « n SUR N », milliers groupés', () => {
    expect(sceneHomeShownLabel(4, 4)).toBe('TOUTES LES SCÈNES AFFICHÉES')
    expect(sceneHomeShownLabel(0, 4)).toBe('0 SUR 4 AFFICHÉES')
    expect(sceneHomeShownLabel(12, 1200)).toBe('12 SUR 1 200 AFFICHÉES')
  })

  it('« Plus · n » compte date et auteur', () => {
    expect(moreFiltersCount(filters({ datePeriod: 'week', authorId: 'u2', pending: true }))).toBe(2)
    expect(moreFiltersCount(EMPTY_SCENE_HOME_FILTERS)).toBe(0)
  })

  it('valeurs disparues : filtre levé ; collections pas encore lues : collection gardée', () => {
    const active = filters({ collectionId: 'c1', character: 'korga', authorId: 'u2' })
    expect(liftVanishedFilters(active, { collectionIds: null, characters: ['korga'], authors: ['u2'] })).toBeNull()
    expect(liftVanishedFilters(active, { collectionIds: [], characters: [], authors: ['u2'] })).toEqual({
      collectionId: null,
      character: null,
    })
  })

  it('libellé de tri : inconnu → récentes d’abord', () => {
    expect(sceneHomeSortLabel('size-asc')).toBe('plus courtes')
    expect(sceneHomeSortLabel('nope' as never)).toBe("récentes d'abord")
  })
})
