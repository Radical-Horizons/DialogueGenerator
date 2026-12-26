/**
 * Playwright E2E — environnement contrôlé :
 * - API : RELOAD=false, DISABLE_AUTH=true pour seeds `request.*` sans Bearer (aligné dev).
 *   Pour exécuter avec auth stricte : retirer DISABLE_AUTH ici et utiliser storageState sur
 *   APIRequestContext (même fichier que e2e/.auth/user.json) pour les PUT/GET documents/costs.
 * - Frontend : VITE_API_BASE_URL vide → URLs relatives `/api` + proxy Vite → :4243 (évite .env local 4242/ngrok).
 */
import os from 'node:os'
import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const AUTH_FILE = 'e2e/.auth/user.json'
// Une seule instance Uvicorn : 4 workers locaux provoquent ECONNREFUSED/proxy Vite sous charge E2E.
const LOCAL_WORKERS = 1
// Ports surchargeables (`E2E_API_PORT`, `E2E_WEB_PORT`) : un agent lance ses e2e sans réutiliser l'app de l'auteur.
// `E2E_DUMMY_LLM=1` (story 20.29) : vrai serveur sur ses propres ports, client factice lent, clés vidées : rien n'est facturé.
const DUMMY_LLM = process.env.E2E_DUMMY_LLM === '1'
if (DUMMY_LLM) {
  process.env.E2E_API_PORT ||= '4343'
  process.env.E2E_WEB_PORT ||= '3300'
}
const API_PORT = process.env.E2E_API_PORT || '4243'
const WEB_PORT = process.env.E2E_WEB_PORT || '3000'
if (process.env.E2E_API_PORT && !process.env.API_BASE) process.env.API_BASE = `http://127.0.0.1:${API_PORT}`

// Archives de scènes du serveur e2e : jamais dans le dossier de l'auteur, jamais envoyées.
const SCENE_BACKUP_DIR = path.join(os.tmpdir(), `dialogue-generator-e2e-backups-${API_PORT}`)
// Suivi d'usage du serveur e2e : `usage-durations.spec.ts` y écrit ses appels, jamais dans `data/llm_usage`.
const LLM_USAGE_DIR = path.join(os.tmpdir(), `dialogue-generator-e2e-usage-${API_PORT}`)
// Tours du modèle de recherche joué, relus par le serveur à chaque tour : une spec écrit le fichier avant de chercher.
const DUMMY_TOOL_SCRIPT = path.resolve(__dirname, 'tmp', 'e2e-search-script.json')

// Chromium déjà présent sur la machine (`PW_CHROMIUM_PATH`), quand celui de Playwright ne peut pas s'y installer (session cloud).
const CHROMIUM_PATH = process.env.PW_CHROMIUM_PATH

/** Le GDD se charge au démarrage : jusqu'à 55 s sur un poste occupé, au ras du défaut de Playwright (60 s). */
const SERVER_START_TIMEOUT_MS = 180_000

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Limiter le parallélisme local : une seule instance Uvicorn sous charge (16 workers → ECONNRESET / proxy Vite).
  workers: process.env.CI ? 1 : LOCAL_WORKERS,
  // `github` nomme dans les annotations une spec verte au deuxième essai : sans lui, elle passe inaperçue.
  reporter: process.env.CI ? [['github'], ['line'], ['html', { open: 'never' }]] : 'html',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'on-first-retry',
    ...(CHROMIUM_PATH ? { launchOptions: { executablePath: CHROMIUM_PATH } } : {}),
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: AUTH_FILE },
      dependencies: ['setup'],
      // `pwa-installability` exige build + preview (SW désactivé en `vite dev` via vite-plugin-pwa) — voir `playwright.pwa.config.ts`.
      // Au modèle factice, tout le reste joue : une spec nouvelle entre en CI sans être inscrite nulle part.
      // Exceptions : la sonde à clé réelle, et la mesure de chargement (`playwright.perf.config.ts`).
      testIgnore: [
        /auth\.spec\.ts/,
        /pwa-installability\.spec\.ts/,
        ...(DUMMY_LLM ? [/e2e-llm-preflight\.spec\.ts/, /perf-document-load\.spec\.ts/] : []),
      ],
    },
    // Edge installé (story 20.14) : `PW_EDGE=1` seulement, la CI Linux n'en a pas.
    ...(process.env.PW_EDGE === '1'
      ? [
          {
            name: 'msedge',
            testMatch: /scene-health\.spec\.ts/,
            use: { ...devices['Desktop Edge'], channel: 'msedge', storageState: AUTH_FILE },
            dependencies: ['setup'],
          },
        ]
      : []),
    {
      name: 'chromium-auth-spec',
      testMatch: /auth\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      command: 'node scripts/getPythonPath.js -m api.main',
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: SERVER_START_TIMEOUT_MS,
      env: {
        API_PORT,
        HEALTH_CHECK_LLM_PING: 'true',
        RELOAD: 'false',
        DISABLE_AUTH: 'true',
        // Seed admin pour auth.setup / auth.spec (login réel après guest-first).
        ADMIN_PASSWORD: 'admin123',
        JWT_SECRET_KEY: process.env.JWT_SECRET_KEY || 'playwright-e2e-jwt-secret',
        // Évite les timeouts sur auth.spec / setup quand la suite déclenche plusieurs POST /login.
        AUTH_RATE_LIMIT_ENABLED: 'false',
        SCENE_BACKUP_DIR,
        LLM_USAGE_DIR,
        SCENE_BACKUP_GIT_URL: '',
        SCENE_BACKUP_GIT_SSH_KEY: '',
        SCENE_BACKUP_HEARTBEAT_URL: '',
        ...(DUMMY_LLM
          ? { OPENAI_API_KEY: '', MISTRAL_API_KEY: '', DUMMY_LLM_DELAY_SECONDS: '3', DUMMY_TOOL_SCRIPT }
          : {}),
      },
    },
    {
      command: 'cd frontend && npm run dev',
      // Root `/` peut répondre 404 (proxy / autre stack) alors que l’app Vite est servie ; évite un second `vite` → EADDRINUSE.
      url: `http://localhost:${WEB_PORT}/index.html`,
      reuseExistingServer: !process.env.CI,
      timeout: SERVER_START_TIMEOUT_MS,
      env: {
        // Force proxy Vite (/api → localhost:4243) ; ignore VITE_API_BASE_URL du .env utilisateur
        VITE_API_BASE_URL: '',
        VITE_DEV_PORT: WEB_PORT,
        VITE_API_PROXY_TARGET: `http://localhost:${API_PORT}`,
      },
    },
  ],
})



