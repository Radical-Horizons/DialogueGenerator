/**
 * Inventaire (story 20.27 lot C) : toute requête de génération du graphe (suite, test, lot,
 * régénération, estimation) prend ses réglages — règles du jeu, prompt système, nombre de
 * réponses, longueur maximale — dans `graphGenerationSettings`, qui lit Réglages › Modèles et
 * budget. Aucun fichier du graphe ne fige un mode de réponses ni ne lit les anciens contrôles de la
 * page Générer (retirée en 20.11 lot D). Même principe que l'inventaire du contexte (story 20.4).
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

/** Vitest tourne depuis `frontend/`. */
const SRC = resolve(process.cwd(), 'src')

/** Fichiers qui construisent une requête de génération du graphe. */
const GRAPH_REQUEST_FILES = [
  'components/graph/NodeEditorPanel.tsx',
  'components/scene/slot/useWriteSlotEstimate.ts',
  'hooks/useSceneReplyEstimate.ts',
  'store/slices/generationSlice.ts',
  // Requête par parent et corps commun des lots (sélection multiple FR88 et tiroir Lot, 20.12 lot B).
  'utils/sceneLotRequest.ts',
]

/** Lots qui délèguent leur requête à `utils/sceneLotRequest.ts`. */
const LOT_REQUEST_USERS = ['hooks/useBatchGenerateFromNodes.ts', 'store/sceneLotStore.ts']

/** Une requête du graphe : contenu du parent, job de lot ou appel direct de l'API du graphe. */
const GRAPH_REQUEST = /\bparent_node_content:|\bstartBatchGenerateFromNodesJob\(|\bgraphAPI\.(generateNode|regenerateNode)\(/
const SHARED_SETTINGS = /\b(currentGraphGenerationSettings|graphGenerationSettings)\(/
const FROZEN_CHOICES_MODE = /choices_mode:\s*['"](capped|free)['"]/
/** Anciens contrôles de la page Générer, restés dans `generationStore` : la scène ne les lit pas. */
const GENERATE_PAGE_SETTINGS =
  /useGenerationStore[\s\S]{0,120}?\b(gameRules|systemPromptOverride|maxChoices|maxCompletionTokens)\b/

/** Hors balayage : clients d'API et types, qui décrivent la requête sans la remplir. */
const NOT_BUILDERS = /^(api|types)\//

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      return name === '__tests__' || name === 'testFixtures' ? [] : sourceFiles(path)
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [relative(SRC, path).split(sep).join('/')]
      : []
  })
}

function read(file: string): string {
  return readFileSync(join(SRC, file), 'utf-8')
}

describe('inventaire des réglages de génération du graphe', () => {
  it.each(GRAPH_REQUEST_FILES)('%s passe par graphGenerationSettings', (file) => {
    expect(read(file)).toMatch(SHARED_SETTINGS)
  })

  it.each(GRAPH_REQUEST_FILES)('%s ne fige aucun mode de réponses', (file) => {
    expect(read(file)).not.toMatch(FROZEN_CHOICES_MODE)
  })

  it.each(GRAPH_REQUEST_FILES)('%s ne lit pas les réglages de la page Générer', (file) => {
    expect(read(file)).not.toMatch(GENERATE_PAGE_SETTINGS)
  })

  it('tout fichier qui construit une requête du graphe est dans l’inventaire', () => {
    const builders = sourceFiles(SRC).filter(
      (file) => !NOT_BUILDERS.test(file) && !LOT_REQUEST_USERS.includes(file) && GRAPH_REQUEST.test(read(file)),
    )

    expect(builders.sort()).toEqual([...GRAPH_REQUEST_FILES].sort())
  })

  it.each(LOT_REQUEST_USERS)('%s construit ses lots par la requête partagée', (file) => {
    expect(read(file)).toMatch(/\bbuildSceneBatchCommonBody\(/)
    expect(read(file)).toMatch(/\bbuildParentSpec\(/)
  })

  it('la source partagée lit bien les Réglages', () => {
    const shared = read('utils/graphGenerationSettings.ts')
    expect(shared).toMatch(/useSceneGenerationSettingsStore/)
    expect(shared).toMatch(/sceneGenerationRequestFields/)
  })
})
