/**
 * Lance `e2e/auth.spec.ts` sur un serveur qui exige un vrai jeton (`DISABLE_AUTH=false`), au client LLM
 * factice et sur ses propres ports : voir `E2E_STRICT_AUTH` dans `playwright.config.ts`.
 */
const { spawnSync } = require('node:child_process')

const result = spawnSync(
  process.execPath,
  [
    require.resolve('@playwright/test/cli'),
    'test',
    'e2e/auth.spec.ts',
    ...process.argv.slice(2),
    '--project=chromium-auth-spec',
    '--reporter=list',
    '--workers=1',
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      E2E_DUMMY_LLM: '1',
      E2E_STRICT_AUTH: '1',
      E2E_API_PORT: process.env.E2E_API_PORT || '4344',
      E2E_WEB_PORT: process.env.E2E_WEB_PORT || '3301',
    },
  },
)
process.exit(result.status ?? 1)
