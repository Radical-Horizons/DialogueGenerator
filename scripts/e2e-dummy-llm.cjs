/**
 * Lance des specs Playwright sur le vrai serveur avec le client LLM factice (aucun appel facturé),
 * sur des ports à part : voir `E2E_DUMMY_LLM` dans `playwright.config.ts`.
 */
const { spawnSync } = require('node:child_process')

const result = spawnSync(
  process.execPath,
  [require.resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2), '--project=chromium', '--reporter=list', '--workers=1'],
  { stdio: 'inherit', env: { ...process.env, E2E_DUMMY_LLM: '1' } },
)
process.exit(result.status ?? 1)
