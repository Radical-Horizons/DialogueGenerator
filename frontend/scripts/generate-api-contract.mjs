/**
 * Écrit `src/api/generated/` depuis le schéma OpenAPI de l'application :
 * - `schema.ts` : les types de l'API ;
 * - `contract.ts` : pour chaque type de l'interface qui porte le nom d'un schéma, la preuve qu'il
 *   lui correspond, vérifiée par `npm run typecheck`.
 *
 * Usage : `npm run api:contract` à la racine du dépôt, après toute modification d'un schéma.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import openapiTS, { astToString } from 'openapi-typescript'
import ts from 'typescript'
import { exportedTypes } from './exported-types.mjs'

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.resolve(frontend, '..')
const src = path.join(frontend, 'src')
const out = path.join(src, 'api', 'generated')
const getPythonPath = createRequire(import.meta.url)('../../scripts/getPythonPath.js')

function readSchema() {
  const dir = mkdtempSync(path.join(tmpdir(), 'api-contract-'))
  try {
    const file = path.join(dir, 'schema.json')
    execFileSync(getPythonPath(root), ['-m', 'scripts.api_contract_schema', file], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    return JSON.parse(readFileSync(file, 'utf8'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const ANY = ts.factory.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)

/** Un objet que l'API ne décrit pas (`Dict[str, Any]`) ne contredit aucun type de l'interface. */
function undescribed(schema) {
  const keys = Object.keys(schema).filter((key) => key !== 'default')
  if (keys.length === 0) return ANY
  const isFreeObject = schema.type === 'object' && !schema.properties && !schema.allOf
  const values = schema.additionalProperties
  if (isFreeObject && (values === undefined || values === true)) return ANY
  return undefined
}

/** Schémas atteints par les corps de requête et par les réponses. */
function usage(schema) {
  const reached = { sent: new Set(), received: new Set() }
  const visit = (node, bucket) => {
    if (Array.isArray(node)) return node.forEach((item) => visit(item, bucket))
    if (!node || typeof node !== 'object') return
    if (typeof node.$ref === 'string') {
      const name = node.$ref.split('/').pop()
      if (bucket.has(name)) return
      bucket.add(name)
      visit(schema.components.schemas[name], bucket)
      return
    }
    Object.values(node).forEach((value) => visit(value, bucket))
  }
  for (const operations of Object.values(schema.paths)) {
    for (const operation of Object.values(operations)) {
      visit(operation.requestBody, reached.sent)
      visit(operation.responses, reached.received)
    }
  }
  return reached
}

/** `extra="allow"` : seuls les champs décrits se comparent, le reste est libre. */
function dropOpenEndings(node) {
  if (!node || typeof node !== 'object') return
  if (node.properties && node.additionalProperties === true) delete node.additionalProperties
  Object.values(node).forEach(dropOpenEndings)
}

const { schema, fingerprint } = readSchema()
dropOpenEndings(schema.components)
const header = `// Généré par \`npm run api:contract\` ; ne pas éditer.\n// Schéma : ${fingerprint}\n`

const types = astToString(
  await openapiTS({ ...structuredClone(schema), paths: {} }, { transform: undescribed, defaultNonNullable: false })
)
writeFileSync(path.join(out, 'schema.ts'), `${header}\n${types}`)

const { sent, received } = usage(schema)
const names = new Set(Object.keys(schema.components.schemas))
const modules = new Map()
const checks = []
for (const [name, module] of exportedTypes(src).sort((a, b) => `${a}`.localeCompare(`${b}`))) {
  const input = names.has(`${name}-Input`) ? `${name}-Input` : name
  const output = names.has(`${name}-Output`) ? `${name}-Output` : name
  const lines = [
    sent.has(input) && ['Sent', input],
    received.has(output) && ['Received', output],
  ].filter(Boolean)
  if (lines.length === 0) continue
  if (!modules.has(module)) modules.set(module, `M${modules.size}`)
  const hand = `${modules.get(module)}.${name}`
  for (const [kind, key] of lines) {
    const types = `${hand}, Api['${key}']`
    checks.push(`  ${kind}<${types}, Unknown<${types}>>,`)
  }
}

writeFileSync(
  path.join(out, 'contract.ts'),
  `${header}
import type { components } from './schema'
${[...modules].map(([module, alias]) => `import type * as ${alias} from '${module}'`).join('\n')}

type Api = components['schemas']
/** Champs de l'interface que l'API ne connaît pas : il ne doit y en avoir aucun. */
type Unknown<Hand, Schema> = Exclude<keyof Hand, keyof Schema>

/** Ce que l'interface envoie est accepté par l'API, qui n'en ignore aucun champ. */
type Sent<Hand extends Schema, Schema, None extends never> = [Hand, None]
/** Ce que l'API répond a la forme que l'interface annonce. */
type Received<Hand, Schema extends Hand, None extends never> = [Schema, None]

export type Contract = [
${checks.join('\n')}
]
`
)
console.log(`${names.size} schémas, ${checks.length} contrôles (${fingerprint})`)
