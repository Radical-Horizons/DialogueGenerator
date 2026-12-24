// @vitest-environment node
/**
 * Le serveur de dev écoute sur toutes les interfaces : tout fichier qu'il accepte de servir
 * (`/@fs/…`) est lisible depuis le réseau local, le `.env` du dépôt compris.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, isFileServingAllowed, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const repository = resolve(frontend, '..')
const nodeModules = realpathSync(resolve(frontend, 'node_modules'))

const SECRET = 'contenu-du-temoin'

const fsUrl = (path: string) => `/@fs/${path.replace(/\\/g, '/').replace(/^\//, '')}`

describe('fichiers servis par Vite en dev', () => {
  let vite: ViteDevServer
  let http: Server
  let origin: string
  let witnessDir: string
  let witness: string

  beforeAll(async () => {
    // `.pem` est refusé par la même liste `deny` que `.env`, sans toucher à un vrai secret.
    mkdirSync(resolve(repository, 'tmp'), { recursive: true })
    witnessDir = mkdtempSync(resolve(repository, 'tmp', 'vite-fs-'))
    witness = resolve(witnessDir, 'temoin.pem')
    writeFileSync(witness, SECRET)

    vite = await createServer({
      root: frontend,
      configFile: resolve(frontend, 'vite.config.ts'),
      // Ni port, ni cache partagé avec un `npm run dev` ouvert, ni pré-compilation des dépendances.
      cacheDir: resolve(tmpdir(), 'dialoguegenerator-vite-fs-test'),
      optimizeDeps: { disabled: true },
      server: { middlewareMode: true, hmr: false },
      logLevel: 'silent',
    })
    http = createHttpServer(vite.middlewares)
    await new Promise<void>((done) => http.listen(0, '127.0.0.1', done))
    origin = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await new Promise((done) => http.close(done))
    await vite.close()
    unlinkSync(witness)
    rmdirSync(witnessDir)
  })

  it.each([
    ['le secret du dépôt', resolve(repository, '.env')],
    ['le secret suivi de ?raw', `${resolve(repository, '.env')}?raw`],
    ['un fichier du dépôt hors de frontend/', resolve(repository, 'package.json')],
    ['un fichier hors du dépôt', resolve(repository, '..', 'hors-depot.txt')],
    ['un fichier du système', resolve(tmpdir(), 'secret.txt')],
  ])('refuse %s', (_label, path) => {
    expect(isFileServingAllowed(fsUrl(path), vite)).toBe(false)
  })

  // Windows ouvre `fichier\` et `fichier::$DATA` comme `fichier`, alors que la liste `deny` de
  // Vite n'y reconnaît plus l'extension.
  it.each(['', '?raw', '%5C', '%5C?raw', '%5C?import&raw', '::$DATA', '::$DATA?raw'])(
    'ne livre pas un secret du dépôt demandé avec le suffixe « %s »',
    async (suffix) => {
      const direct = await fetch(`${origin}${fsUrl(witness)}${suffix}`)
      expect(await direct.text()).not.toContain(SECRET)

      const fromFrontend = `${fsUrl(frontend)}/..%5C${witness.slice(repository.length + 1).replace(/\\/g, '%5C')}`
      const climbing = await fetch(`${origin}${fromFrontend}${suffix}`)
      expect(await climbing.text()).not.toContain(SECRET)
    },
  )

  it.each([
    ['une source', resolve(frontend, 'src', 'main.tsx')],
    ['un module de node_modules', resolve(nodeModules, 'reactflow', 'dist', 'style.css')],
  ])('sert %s', async (_label, path) => {
    expect((await fetch(`${origin}${fsUrl(path)}`)).status).toBe(200)
  })
})
