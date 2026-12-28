import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest'
import { useContextConfigStore } from './contextConfigStore'
import * as configAPI from '../api/config'
import { safeStorage } from '../utils/safeStorage'
import { USER_SETTING_STORAGE_KEYS, USER_SETTINGS_REGISTRY } from '../utils/userSettingsRegistry'
import * as settingsSync from '../utils/userSettingsSync'
import { apiRefusal } from '../testFixtures/apiErrors'

vi.mock('../api/config', () => ({
  getContextFields: vi.fn(),
  getDefaultFieldConfig: vi.fn(),
  getFieldSuggestions: vi.fn(),
  invalidateContextFieldsCache: vi.fn(),
  previewContext: vi.fn(),
}))

const mockConfigAPI = vi.mocked(configAPI)

describe('contextConfigStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockConfigAPI.invalidateContextFieldsCache.mockResolvedValue(undefined)
    useContextConfigStore.setState({
      fieldConfigs: {
        character: [],
        location: [],
        item: [],
        species: [],
        community: [],
      },
      essentialFields: {},
      fieldDefaultsInitialized: {},
      fieldDefaultsVersion: 3,
      narrowedFields: {},
      organization: 'narrative',
      availableFields: {},
      uniqueFieldsByItem: {},
      suggestions: {},
      isLoading: false,
      fieldErrors: {},
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,
    })
  })

  it('devrait initialiser avec des valeurs par défaut', () => {
    const store = useContextConfigStore.getState()
    
    expect(store.organization).toBe('narrative')
    expect(store.fieldConfigs).toEqual({
      character: [],
      location: [],
      item: [],
      species: [],
      community: [],
    })
    expect(store.isLoading).toBe(false)
    expect(store.fieldErrors).toEqual({})
  })

  it('devrait permettre de basculer un champ', () => {
    // Ajouter un champ
    useContextConfigStore.getState().toggleField('character', 'Nom')
    let state = useContextConfigStore.getState()
    expect(state.fieldConfigs.character).toContain('Nom')
    
    // Retirer le champ
    useContextConfigStore.getState().toggleField('character', 'Nom')
    state = useContextConfigStore.getState()
    expect(state.fieldConfigs.character).not.toContain('Nom')
  })

  it('devrait permettre de changer le mode d\'organisation', () => {
    useContextConfigStore.getState().setOrganization('narrative')
    let state = useContextConfigStore.getState()
    expect(state.organization).toBe('narrative')
    
    useContextConfigStore.getState().setOrganization('minimal')
    state = useContextConfigStore.getState()
    expect(state.organization).toBe('minimal')
  })

  it('devrait permettre de réinitialiser aux valeurs par défaut', () => {
    const store = useContextConfigStore.getState()
    
    // Modifier l'état
    store.toggleField('character', 'Nom')
    store.setOrganization('minimal')
    
    // Réinitialiser
    store.resetToDefault()
    
    expect(store.fieldConfigs.character).toEqual([])
    expect(store.organization).toBe('narrative')
  })

  it('devrait sélectionner tous les champs détectés par défaut', async () => {
    mockConfigAPI.getContextFields.mockResolvedValue({
      element_type: 'character',
      total: 3,
      fields: {
        Nom: {
          path: 'Nom',
          label: 'Nom',
          type: 'string',
          depth: 0,
          frequency: 1,
          suggested: false,
          is_metadata: true,
          is_essential: true,
        },
        'sections._general': {
          path: 'sections._general',
          label: 'Sections > General',
          type: 'string',
          depth: 1,
          frequency: 1,
          suggested: false,
          is_metadata: false,
        },
        'stats.force': {
          path: 'stats.force',
          label: 'Stats > Force',
          type: 'number',
          depth: 1,
          frequency: 0.5,
          suggested: false,
          is_metadata: false,
        },
      },
    })

    await useContextConfigStore.getState().detectFields('character')

    expect(useContextConfigStore.getState().fieldConfigs.character).toEqual([
      'Nom',
      'sections._general',
      'stats.force',
    ])
    expect(useContextConfigStore.getState().fieldDefaultsInitialized.character).toBe(true)
  })

  it('devrait réinitialiser vers tous les champs disponibles', () => {
    useContextConfigStore.setState({
      availableFields: {
        character: {
          Nom: {
            path: 'Nom',
            label: 'Nom',
            type: 'string',
            depth: 0,
            frequency: 1,
            suggested: false,
            is_metadata: true,
            is_essential: true,
          },
          Bio: {
            path: 'Bio',
            label: 'Bio',
            type: 'string',
            depth: 0,
            frequency: 1,
            suggested: false,
            is_metadata: false,
          },
        },
      },
      essentialFields: { character: ['Nom'] },
      fieldConfigs: {
        character: [],
        location: [],
        item: [],
        species: [],
        community: [],
      },
    })

    useContextConfigStore.getState().resetToDefault()

    expect(useContextConfigStore.getState().fieldConfigs.character).toEqual(['Nom', 'Bio'])
  })

  it('devrait borner les règles d’optimisation contexte (FR21)', () => {
    useContextConfigStore.getState().setContextOptimizationPinnedKeys(['a', 'a', 'characters:X'])
    expect(useContextConfigStore.getState().contextOptimizationPinnedKeys).toEqual(['a', 'characters:X'])
    useContextConfigStore.getState().setContextOptimizationStrategy('aggressive')
    expect(useContextConfigStore.getState().contextOptimizationStrategy).toBe('aggressive')
    useContextConfigStore.getState().setContextOptimizationProxyThreshold(0)
    expect(useContextConfigStore.getState().contextOptimizationProxyThreshold).toBe(1)
    useContextConfigStore.getState().setContextOptimizationProxyThreshold(200)
    expect(useContextConfigStore.getState().contextOptimizationProxyThreshold).toBe(100)
  })
})

const state = () => useContextConfigStore.getState()

const field = (path: string, flags: { is_essential?: boolean | string; is_metadata?: boolean | string } = {}) => ({
  path,
  label: path,
  type: 'string',
  depth: 0,
  frequency: 1,
  suggested: false,
  ...flags,
})

/** Drapeaux en chaîne ou en booléen, comme l'API les rend. */
const CHARACTER_FIELDS = {
  Nom: field('Nom', { is_essential: true, is_metadata: 'true' }),
  Alignement: field('Alignement', { is_metadata: true }),
  Résumé: field('Résumé', { is_essential: 'true', is_metadata: false }),
  Voix: field('Voix'),
}

const detected = (fields: Record<string, ReturnType<typeof field>>, elementType = 'character') => ({
  element_type: elementType,
  total: Object.keys(fields).length,
  fields,
})

const INITIAL = useContextConfigStore.getInitialState()

describe('champs cochés', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useContextConfigStore.setState(
      { ...INITIAL, availableFields: { character: CHARACTER_FIELDS }, essentialFields: { character: ['Repli'] } },
      true,
    )
  })

  it('un champ essentiel du contexte ne se décoche pas, une métadonnée essentielle oui', () => {
    state().selectAllFields('character')
    const before = state().fieldConfigs
    state().toggleField('character', 'Résumé')
    expect(state().fieldConfigs).toBe(before)
    state().toggleField('character', 'Nom')
    expect(state().fieldConfigs.character).toEqual(['Repli', 'Alignement', 'Résumé', 'Voix'])
  })

  it.each([
    ['selectAllFields', ['Repli', 'Nom', 'Alignement', 'Résumé', 'Voix'], false],
    ['selectEssentialFields', ['Résumé'], true],
    ['selectEssentialMetadataFields', ['Nom'], true],
  ] as const)('%s : ce type seul, noté comme choisi', (action, paths, narrowed) => {
    state()[action]('character')
    expect(state().fieldConfigs).toEqual({ ...INITIAL.fieldConfigs, character: paths })
    expect(state().fieldDefaultsInitialized).toEqual({ character: true })
    expect(state().narrowedFields).toEqual({ character: narrowed })
  })

  it('décocher réduit la fiche, tout recocher la rend entière', () => {
    state().selectAllFields('character')
    state().toggleField('character', 'Voix')
    expect(state().narrowedFields).toEqual({ character: true })
    state().toggleField('character', 'Voix')
    expect(state().narrowedFields).toEqual({ character: false })
  })

  it('sans champ détecté, les essentiels viennent de la configuration du serveur', () => {
    useContextConfigStore.setState({ availableFields: {} })
    state().selectEssentialFields('character')
    expect(state().fieldConfigs.character).toEqual(['Repli'])
    state().selectEssentialMetadataFields('character')
    expect(state().fieldConfigs.character).toEqual([])
  })

  it('remettre les défauts : réglages compris, un type sans champ connu reste à remplir', () => {
    useContextConfigStore.setState({
      essentialFields: { character: ['Résumé'], item: ['Usage'] },
      organization: 'minimal',
      contextOptimizationPinnedKeys: ['characters:X'],
      contextOptimizationStrategy: 'aggressive',
      contextOptimizationProxyThreshold: 12,
    })
    state().resetToDefault()
    expect(state()).toMatchObject({
      fieldConfigs: {
        character: ['Résumé', 'Nom', 'Alignement', 'Voix'],
        location: [],
        item: ['Usage'],
        species: [],
        community: [],
      },
      fieldDefaultsInitialized: { character: true, location: false, item: true, species: false, community: false },
      narrowedFields: {},
      organization: 'narrative',
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,
    })
  })

  it('règles d’optimisation : seuil illisible au défaut, 200 clés au plus, espaces retirés', () => {
    state().setContextOptimizationProxyThreshold(Number.NaN)
    expect(state().contextOptimizationProxyThreshold).toBe(50)
    state().setContextOptimizationProxyThreshold(33.6)
    expect(state().contextOptimizationProxyThreshold).toBe(34)
    state().setContextOptimizationPinnedKeys([' a ', '', ...Array.from({ length: 300 }, (_, i) => `k${i}`)])
    expect(state().contextOptimizationPinnedKeys).toHaveLength(200)
    expect(state().contextOptimizationPinnedKeys[0]).toBe('a')
  })
})

describe('lectures du serveur', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockConfigAPI.invalidateContextFieldsCache.mockResolvedValue(undefined)
    useContextConfigStore.setState(INITIAL, true)
  })
  afterEach(() => vi.restoreAllMocks())

  it('détecter garde les champs déjà choisis, et range les champs propres à une fiche', async () => {
    useContextConfigStore.setState({ fieldConfigs: { ...INITIAL.fieldConfigs, character: ['Voix'] } })
    mockConfigAPI.getContextFields.mockResolvedValue({
      ...detected(CHARACTER_FIELDS),
      unique_fields_by_item: { Akthar: { Tic: 'Tic' } },
    })
    const detection = state().detectFields('character')
    expect(state().isLoading).toBe(true)
    await detection
    expect(state()).toMatchObject({
      isLoading: false,
      fieldConfigs: { character: ['Voix'] },
      fieldDefaultsInitialized: {},
      availableFields: { character: CHARACTER_FIELDS },
      uniqueFieldsByItem: { character: { Akthar: { Tic: 'Tic' } } },
    })
  })

  it('détecter aboutit même si le cache ne s’invalide pas', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockConfigAPI.invalidateContextFieldsCache.mockRejectedValue(new Error('cache'))
    mockConfigAPI.getContextFields.mockResolvedValue(detected(CHARACTER_FIELDS))
    await state().detectFields('character')
    expect(Object.keys(state().availableFields.character)).toHaveLength(4)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('une détection refusée se dit et remonte', async () => {
    const refused = apiRefusal('GDD absent')
    mockConfigAPI.getContextFields.mockRejectedValue(refused)
    await expect(state().detectFields('character')).rejects.toBe(refused)
    expect(state()).toMatchObject({ isLoading: false, fieldErrors: { character: 'Champs non détectés : GDD absent.' } })
  })

  it('suggestions : rangées par type, un échec ne bloque rien', async () => {
    mockConfigAPI.getFieldSuggestions.mockResolvedValueOnce({ element_type: 'item', suggested_fields: ['Usage'] })
    await state().loadSuggestions('item', 'marchandage')
    expect(mockConfigAPI.getFieldSuggestions).toHaveBeenCalledWith('item', 'marchandage')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockConfigAPI.getFieldSuggestions.mockRejectedValueOnce(new Error('non'))
    await state().loadSuggestions('character')
    expect(state().suggestions).toEqual({ item: ['Usage'] })
    expect(error).toHaveBeenCalledOnce()
  })

  it('défauts du serveur : seuls les types jamais réglés prennent tous leurs champs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    useContextConfigStore.setState({
      fieldConfigs: { ...INITIAL.fieldConfigs, location: ['Climat'] },
      fieldDefaultsInitialized: { species: true },
    })
    mockConfigAPI.getDefaultFieldConfig.mockResolvedValue({
      essential_fields: { character: ['Résumé'], item: ['Usage'] },
      default_fields: { community: ['Rites'] },
    })
    mockConfigAPI.getContextFields.mockImplementation(async (elementType) => {
      if (elementType === 'community') throw new Error('illisible')
      return elementType === 'character'
        ? detected(CHARACTER_FIELDS)
        : detected({ Poids: field('Poids') }, elementType)
    })
    await state().loadDefaultConfig()

    expect(mockConfigAPI.getContextFields.mock.calls.map(([type]) => type)).toEqual(['character', 'item', 'community'])
    expect(state()).toMatchObject({
      essentialFields: { character: ['Résumé'], item: ['Usage'] },
      fieldConfigs: {
        character: ['Résumé', 'Nom', 'Alignement', 'Voix'],
        location: ['Climat'],
        item: ['Usage', 'Poids'],
        species: [],
        community: ['Rites'],
      },
      fieldDefaultsInitialized: { character: true, item: true, species: true, community: true },
    })
    expect(Object.keys(state().availableFields)).toEqual(['character', 'item'])
    expect(warn).toHaveBeenCalledOnce()
  })

  it('défauts du serveur illisibles : rien ne change', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockConfigAPI.getDefaultFieldConfig.mockRejectedValue(new Error('hors ligne'))
    await state().loadDefaultConfig()
    expect(state().fieldConfigs).toBe(INITIAL.fieldConfigs)
    expect(error).toHaveBeenCalledOnce()
  })

  it('aperçu : essentiels d’abord, budget par défaut, échec remonté, sans se faire passer pour une détection refusée', async () => {
    useContextConfigStore.setState({
      fieldConfigs: { character: ['Voix', 'Résumé'] },
      essentialFields: { character: ['Résumé'] },
      narrowedFields: { character: true },
      organization: 'narrative',
    })
    mockConfigAPI.previewContext.mockResolvedValueOnce({ preview: 'texte', tokens: 3 })
    await expect(state().getPreview({ characters: ['Akthar'] }, 'Une forge')).resolves.toEqual({
      preview: 'texte',
      tokens: 3,
    })
    expect(mockConfigAPI.previewContext).toHaveBeenCalledWith({
      selected_elements: { characters: ['Akthar'] },
      field_configs: { character: ['Résumé', 'Voix'] },
      organization_mode: 'narrative',
      scene_instruction: 'Une forge',
      max_tokens: 70000,
    })
    mockConfigAPI.previewContext.mockRejectedValueOnce(new Error('trop long'))
    await expect(state().getPreview({}, '', 10)).rejects.toThrow('trop long')
    expect(state().fieldErrors).toEqual({})
  })

  it('détection en échec : dite pour son type, pas effacée par le suivant, levée quand ce type est lu', async () => {
    mockConfigAPI.getContextFields.mockRejectedValueOnce(new Error('coupure'))
    await expect(state().detectFields('character')).rejects.toThrow()
    mockConfigAPI.getContextFields.mockResolvedValue({ fields: {}, unique_fields_by_item: {} } as never)
    await state().detectFields('location')
    expect(Object.keys(state().fieldErrors)).toEqual(['character'])
    expect(state().fieldErrors.character).toMatch(/^Champs non détectés/)
    await state().detectFields('character')
    expect(state().fieldErrors).toEqual({})
  })
})

describe('copie du poste et du compte', () => {
  const rehydrate = async (persisted: Record<string, unknown>) => {
    safeStorage.setItem(USER_SETTING_STORAGE_KEYS.context, JSON.stringify({ state: persisted, version: 0 }))
    await useContextConfigStore.persist.rehydrate()
  }

  beforeEach(() => useContextConfigStore.setState(INITIAL, true))
  afterEach(() => vi.restoreAllMocks())

  it('même version : les choix reviennent, les règles hors bornes sont ramenées', async () => {
    await rehydrate({
      fieldConfigs: { character: ['Voix'] },
      fieldDefaultsInitialized: { item: true },
      narrowedFields: { character: true },
      fieldDefaultsVersion: 3,
      organization: 'default',
      contextOptimizationPinnedKeys: ['a', 'a'],
      contextOptimizationStrategy: 'aggressive',
      contextOptimizationProxyThreshold: 900,
    })
    expect(state()).toMatchObject({
      fieldConfigs: { character: ['Voix'], location: [], item: [], species: [], community: [] },
      fieldDefaultsInitialized: { character: true, item: true },
      narrowedFields: { character: true },
      organization: 'default',
      contextOptimizationPinnedKeys: ['a'],
      contextOptimizationStrategy: 'aggressive',
      contextOptimizationProxyThreshold: 100,
    })
  })

  it('version précédente des défauts : les champs repartent de zéro, les autres réglages restent', async () => {
    await rehydrate({
      fieldConfigs: { character: ['Voix'] },
      fieldDefaultsInitialized: { character: true },
      organization: 'minimal',
      contextOptimizationStrategy: 'inconnue',
    })
    expect(state()).toMatchObject({
      fieldConfigs: INITIAL.fieldConfigs,
      fieldDefaultsInitialized: {},
      fieldDefaultsVersion: 3,
      organization: 'minimal',
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,
    })
  })

  it('version précédente : « Par défaut » n’avait aucun effet, le rendu reste celui des générations', async () => {
    await rehydrate({ fieldDefaultsVersion: 2, organization: 'default' })
    expect(state().organization).toBe('narrative')
    const entry = USER_SETTINGS_REGISTRY.find(({ namespace }) => namespace === 'context')!
    entry.write({ fieldDefaultsVersion: 2, organization: 'default', fieldConfigs: { character: ['Nom'] } })
    expect(state()).toMatchObject({ organization: 'narrative', fieldConfigs: INITIAL.fieldConfigs, narrowedFields: {} })
  })

  it('valeur du compte : ses clés remplacent celles du poste, une forme inattendue est ignorée', () => {
    const entry = USER_SETTINGS_REGISTRY.find(({ namespace }) => namespace === 'context')!
    state().setContextOptimizationPinnedKeys(['a'])
    entry.write({ fieldDefaultsVersion: 3, fieldConfigs: { character: ['Nom'] }, organization: null })
    entry.write(['pas', 'un', 'objet'])
    expect(state()).toMatchObject({
      fieldConfigs: { character: ['Nom'] },
      organization: 'narrative',
      contextOptimizationPinnedKeys: ['a'],
    })
  })

  it('seul un réglage gardé part au compte, avec tous les autres', () => {
    const queued = vi.spyOn(settingsSync, 'queueUserSettingUpdate').mockImplementation(() => {})
    useContextConfigStore.setState({ isLoading: true, suggestions: { item: ['x'] } })
    expect(queued).not.toHaveBeenCalled()
    state().setOrganization('minimal')
    expect(queued).toHaveBeenCalledExactlyOnceWith('context', 'config', {
      fieldConfigs: INITIAL.fieldConfigs,
      fieldDefaultsInitialized: {},
      narrowedFields: {},
      fieldDefaultsVersion: 3,
      organization: 'minimal',
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,
    })
    const stored = JSON.parse(safeStorage.getItem(USER_SETTING_STORAGE_KEYS.context)!) as { state: unknown }
    expect(stored.state).toEqual(queued.mock.calls[0][2])
  })
})
