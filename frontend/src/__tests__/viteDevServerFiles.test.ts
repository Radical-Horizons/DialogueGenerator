// @vitest-environment node
/**
 * Le serveur de dev écoute sur toutes les interfaces : tout fichier qu'il accepte de servir
 * (`/@fs/…`) est lisible depuis le réseau local, le `.env` du dépôt compris.
 */
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, isFileServingAllowed, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const repository = resolve(frontend, '..')

const fsUrl = (path: string) => `/@fs/${path.replace(/\\/g, '/').replace(/^\//, '')}`

describe('fichiers servis par Vite en dev', () => {
  let server: ViteDevServer

  beforeAll(async () => {
    server = await createServer({
      root: frontend,
      configFile: resolve(frontend, 'vite.config.ts'),
      // Ni port, ni cache partagé avec un `npm run dev` ouvert, ni pré-compilation des dépendances.
      cacheDir: resolve(tmpdir(), 'dialoguegenerator-vite-fs-test'),
      optimizeDeps: { disabled: true },
      server: { middlewareMode: true, hmr: false },
      logLevel: 'silent',
    })
  })

  afterAll(async () => {
    await server.close()
  })

  it.each([
    ['le secret du dépôt', resolve(repository, '.env')],
    ['le secret suivi de ?raw', `${resolve(repository, '.env')}?raw`],
    ['un fichier hors du dépôt', resolve(repository, '..', 'hors-depot.txt')],
    ['un fichier du système', resolve(tmpdir(), 'secret.txt')],
  ])('refuse %s', (_label, path) => {
    expect(isFileServingAllowed(fsUrl(path), server)).toBe(false)
  })

  it.each([
    ['une source', resolve(frontend, 'src', 'main.tsx')],
    ['une fixture du dépôt', resolve(repository, 'tests', 'fixtures', 'scene_slot_scopes.json')],
    ['un module de node_modules', resolve(realpathSync(resolve(frontend, 'node_modules')), 'reactflow', 'dist', 'style.css')],
  ])('sert %s', (_label, path) => {
    expect(isFileServingAllowed(fsUrl(path), server)).toBe(true)
  })
})
