/**
 * Golden de l'export Unity, chemin front (Story 20.1, risque R-01).
 *
 * Chaque dialogue de `tests/fixtures/unity_dialogues/inputs/` est chargé comme le fait l'éditeur
 * (`loadDialogueByDocumentId`), et `front-canonique` fige le document que l'enregistrement en
 * envoie (`buildSavePayload`). C'est l'entrée du chemin `export-apres-edition` du pytest, qui
 * l'enregistre puis l'exporte : régénérer ici d'abord.
 *
 * La sortie est comparée au texte de `expected/front-canonique/<fixture>.json` (ou `.error.txt`
 * quand l'éditeur rejette l'entrée). Les attendus figent le comportement actuel, défauts compris ;
 * `UPDATE_GOLDEN=1` les régénère. Pendant serveur : `tests/services/test_unity_export_golden.py`.
 *
 * `scripts/golden-export-local.py` rejoue ce fichier sur les dialogues de l'auteur, dossiers donnés
 * par `GOLDEN_INPUTS_DIR` et `GOLDEN_EXPECTED_DIR`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

vi.mock('../api/documents')

import { useGraphStore } from '../store/graphStore'
import { loadScene } from '../testFixtures/loadScene'
import { buildSavePayload } from '../utils/graphSavePayload'
import { UNITY_SCHEMA_VERSION } from '../utils/unitySchemaVersion'

/** Vitest tourne depuis `frontend/` (CI et scripts npm), comme les tests PWA. */
const GOLDEN_ROOT = resolve(process.cwd(), '..', 'tests', 'fixtures', 'unity_dialogues')
const INPUTS_DIR = process.env.GOLDEN_INPUTS_DIR ?? join(GOLDEN_ROOT, 'inputs')
const EXPECTED_DIR = process.env.GOLDEN_EXPECTED_DIR ?? join(GOLDEN_ROOT, 'expected')
const PATH_NAME = 'front-canonique'
const UPDATE = process.env.UPDATE_GOLDEN === '1'

const FIXTURES = readdirSync(INPUTS_DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -'.json'.length))
  .sort()

/** Fiche de scène ajoutée à l'entrée pour vérifier qu'elle reste à part du document. */
let injectedScene: Record<string, unknown> | null = null

/** Fixtures au format document : seules elles peuvent porter `scene`. */
const DOCUMENT_FIXTURES = FIXTURES.filter(
  (name) => !Array.isArray(JSON.parse(readFileSync(join(INPUTS_DIR, `${name}.json`), 'utf-8'))),
)

/** Une liste nue de répliques arrive du serveur sous sa forme canonique (`to_canonical_document`). */
async function loadFixture(fixture: string): Promise<void> {
  const stored = JSON.parse(readFileSync(join(INPUTS_DIR, `${fixture}.json`), 'utf-8')) as object
  const document = Array.isArray(stored) ? { schemaVersion: UNITY_SCHEMA_VERSION, nodes: stored } : stored
  await loadScene(injectedScene ? { ...document, scene: injectedScene } : document, fixture)
}

async function renderSaved(fixture: string): Promise<string> {
  await loadFixture(fixture)
  return JSON.stringify(buildSavePayload(useGraphStore.getState()).document, null, 2)
}

function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}\n`
  let detail: string | undefined
  try {
    detail = JSON.stringify(err)
  } catch {
    detail = undefined
  }
  return `${typeof err}: ${detail ?? String(err)}\n`
}

async function render(fixture: string): Promise<{ extension: string; text: string }> {
  try {
    return { extension: '.json', text: await renderSaved(fixture) }
  } catch (err) {
    return { extension: '.error.txt', text: describeError(err) }
  }
}

function firstDifference(expected: string, actual: string): string {
  const expectedLines = expected.split('\n')
  const actualLines = actual.split('\n')
  const count = Math.max(expectedLines.length, actualLines.length)
  for (let index = 0; index < count; index += 1) {
    const exp = expectedLines[index] ?? '<fin du fichier>'
    const act = actualLines[index] ?? '<fin du fichier>'
    if (exp !== act) {
      return `ligne ${index + 1}\n  attendu : ${JSON.stringify(exp)}\n  obtenu  : ${JSON.stringify(act)}`
    }
  }
  return 'aucune ligne ne diffère'
}

/**
 * Compare `actual` à `<expectedDir>/<chemin>/<fixture><extension>` ; renvoie un
 * message d'écart, ou `null`. En mode mise à jour, réécrit l'attendu et retire
 * l'autre forme (`.json` ou `.error.txt`).
 */
function compareWithGolden(
  expectedDir: string,
  pathName: string,
  fixture: string,
  extension: string,
  actual: string,
  update = false,
): string | null {
  const targetDir = join(expectedDir, pathName)
  const expectedPath = join(targetDir, `${fixture}${extension}`)
  const otherExtension = extension === '.json' ? '.error.txt' : '.json'
  const otherPath = join(targetDir, `${fixture}${otherExtension}`)

  if (update) {
    mkdirSync(targetDir, { recursive: true })
    writeFileSync(expectedPath, actual, 'utf-8')
    if (existsSync(otherPath)) unlinkSync(otherPath)
    return null
  }

  const label = `golden ${fixture} / ${pathName}`
  if (!existsSync(expectedPath)) {
    if (existsSync(otherPath)) {
      return `${label} : la sortie est un ${extension} alors que l'attendu est ${fixture}${otherExtension}`
    }
    return `${label} : attendu absent (${fixture}${extension}) — lancer avec UPDATE_GOLDEN=1`
  }
  const expected = readFileSync(expectedPath, 'utf-8')
  if (expected === actual) return null
  return `${label} (${fixture}${extension}) : ${firstDifference(expected, actual)}`
}

describe('p0 — golden export Unity (chemin front)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
  })

  it('trouve les fixtures d’entrée', () => {
    expect(FIXTURES.length).toBeGreaterThan(0)
  })

  it.each(FIXTURES)(`%s / ${PATH_NAME}`, async (fixture) => {
    const { extension, text } = await render(fixture)
    expect(compareWithGolden(EXPECTED_DIR, PATH_NAME, fixture, extension, text, UPDATE)).toBeNull()
  })

  describe('document portant une fiche de scène : sortie identique', () => {
    afterEach(() => {
      injectedScene = null
    })

    it.each(DOCUMENT_FIXTURES)(`%s / ${PATH_NAME} sans scene`, async (fixture) => {
      injectedScene = { brief: 'Jamais exporté', npcs: [{ name: 'X', entryId: null }] }

      const { extension, text } = await render(fixture)

      expect(useGraphStore.getState().scene?.brief).toBe('Jamais exporté')
      expect(text).not.toContain('Jamais exporté')
      expect(compareWithGolden(EXPECTED_DIR, PATH_NAME, fixture, extension, text)).toBeNull()
    })
  })
})

describe('compareWithGolden', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'golden-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('nomme la fixture, le chemin et la première ligne qui diffère', () => {
    mkdirSync(join(dir, 'front-canonique'))
    writeFileSync(join(dir, 'front-canonique', 'demo.json'), '{\n  "a": 1\n}', 'utf-8')

    const message = compareWithGolden(dir, 'front-canonique', 'demo', '.json', '{\n  "a": 2\n}')

    expect(message).toContain('demo / front-canonique')
    expect(message).toContain('ligne 2')
  })

  it('échoue sans attendu et n’écrit rien hors du mode mise à jour', () => {
    const message = compareWithGolden(dir, 'front-canonique', 'neuf', '.json', '{}')

    expect(message).toContain('UPDATE_GOLDEN=1')
    expect(existsSync(join(dir, 'front-canonique'))).toBe(false)
  })

  it('en mise à jour, réécrit l’attendu et retire l’autre forme', () => {
    mkdirSync(join(dir, 'front-canonique'))
    writeFileSync(join(dir, 'front-canonique', 'demo.error.txt'), 'Error: ancien\n', 'utf-8')

    expect(compareWithGolden(dir, 'front-canonique', 'demo', '.json', '{}', true)).toBeNull()

    expect(readFileSync(join(dir, 'front-canonique', 'demo.json'), 'utf-8')).toBe('{}')
    expect(existsSync(join(dir, 'front-canonique', 'demo.error.txt'))).toBe(false)
    expect(compareWithGolden(dir, 'front-canonique', 'demo', '.json', '{}')).toBeNull()
  })

  it('signale une sortie .json quand l’attendu est un .error.txt', () => {
    mkdirSync(join(dir, 'front-canonique'))
    writeFileSync(join(dir, 'front-canonique', 'demo.error.txt'), 'Error: refus\n', 'utf-8')

    const message = compareWithGolden(dir, 'front-canonique', 'demo', '.json', '{}')

    expect(message).toContain('demo / front-canonique')
    expect(message).toContain('demo.error.txt')
  })

  it('décrit un rejet circulaire ou indéfini sans lever', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(describeError(circular)).toBe('object: [object Object]\n')
    expect(describeError(undefined)).toBe('undefined: undefined\n')
  })

  it('décrit un rejet qui n’est pas une Error par son JSON', () => {
    expect(describeError({ response: { status: 404 } })).toBe(
      'object: {"response":{"status":404}}\n',
    )
  })
})
