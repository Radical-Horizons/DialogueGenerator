/**
 * E2E : export Unity depuis la scène (vue Graphe → Actions ▾ → Export Unity).
 *
 * Le texte tapé à l'instant est enregistré, le serveur rend le document enregistré, et ce rendu se
 * télécharge aussitôt, puis à nouveau depuis le bandeau. Refusé par le schéma, il ne se télécharge pas : ses erreurs s'affichent.
 */
import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { uniqueE2EDocumentId, seedDocumentWithRetry, gotoSceneGraphAndWaitForDocument } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_PREFIX = 'e2e-small-dialogue-unity-export'

const NODE_A = 'START'
const NODE_B = 'node-b2c3d4e5f678901234567890abcdef12'

const FIXTURE_DOC = {
  schemaVersion: '1.2.0',
  nodes: [
    {
      id: NODE_A,
      stableId: 'node-a1b2c3d4e5f6789012345678abcdef01',
      displayName: 'Racine',
      speaker: 'E2E',
      line: 'Racine avec un choix',
      choices: [
        {
          choiceId: 'e2e_go_next',
          text: 'Aller au nœud suivant',
          targetNode: NODE_B,
        },
      ],
    },
    {
      id: NODE_B,
      stableId: NODE_B,
      displayName: 'Suite',
      speaker: 'E2E',
      line: 'Nœud cible du choix.',
    },
  ],
}

async function loginIfNeeded(page: Page): Promise<void> {
  await page.goto('/scene')
  const onLogin = await page
    .getByRole('heading', { name: /connexion/i })
    .isVisible({ timeout: E2E_MS.control })
    .catch(() => false)
  if (onLogin) {
    await page.getByLabel(/nom d'utilisateur/i).fill('admin')
    await page.getByLabel(/mot de passe/i).fill('admin123')
    await page.getByRole('button', { name: /se connecter/i }).click()
    await expect(page).toHaveURL(/\//, { timeout: E2E_MS.ui })
  }
}

async function openSceneGraphOfFixture(page: Page, fixtureId: string): Promise<void> {
  await loginIfNeeded(page)
  await gotoSceneGraphAndWaitForDocument(page, fixtureId)
}

async function deleteFixture(
  request: Parameters<Parameters<typeof test>[1]>[0]['request'],
  fixtureId: string
): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${fixtureId}`)
  if (!res.ok() && res.status() !== 404) {
    const text = await res.text().catch(() => '')
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${text}`)
  }
}

test.describe('Graph — petit dialogue + export Unity', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.cost)

  test.afterEach(async ({ request }, testInfo) => {
    await deleteFixture(request, uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo))
  })

  test('le fichier téléchargé est le rendu serveur du texte tapé à l’instant', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    await openSceneGraphOfFixture(page, fixtureId)

    const graphEditor = page.getByTestId('graph-editor')
    await expect(graphEditor.locator('.react-flow__node')).toHaveCount(2, { timeout: E2E_MS.graphCanvas })
    await expect(graphEditor.locator('.react-flow__edge')).not.toHaveCount(0)

    const card = page.locator(`.react-flow__node[data-id="${NODE_A}"]`)
    await card.getByTestId('dialogue-choice-read').first().click()
    await expect(card.getByRole('textbox', { name: 'Réponse 1' })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(', tout de suite')
    await page.keyboard.press('Escape')

    // En scène, ↶ ↷ et Actions ▾ vivent dans la barre de vue, hors du conteneur du graphe.
    await page.getByTestId('btn-actions-dropdown').click()
    const downloadPromise = page.waitForEvent('download', { timeout: E2E_MS.ui })
    await page.getByTestId('btn-export-unity').click()
    const downloaded = await readFile(await (await downloadPromise).path(), 'utf-8')

    await expect(toastText(page, /Scène exportée/i)).toBeVisible({ timeout: E2E_MS.ui })
    // Conforme : rien à lire, le panneau de validation ne s'ouvre pas.
    await expect(page.getByTestId('schema-validation-panel')).toHaveCount(0)

    const againPromise = page.waitForEvent('download')
    await page.getByTestId('export-download-button').click()
    expect(await readFile(await (await againPromise).path(), 'utf-8')).toBe(downloaded)

    const served = await request.get(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(fixtureId)}/download`)
    expect(served.ok()).toBe(true)
    expect(downloaded).toBe(await served.text())
    const document = JSON.parse(downloaded) as { schemaVersion: string; nodes: { choices?: { text: string }[] }[] }
    expect(document.schemaVersion).toBe('1.2.0')
    expect(document.nodes[0].choices?.map((choice) => choice.text)).toEqual(['Aller au nœud suivant, tout de suite'])
  })

  test('refusé par le schéma : les erreurs s’affichent, rien ne se télécharge', async ({ page, request }, testInfo) => {
    const fixtureId = uniqueE2EDocumentId(FIXTURE_PREFIX, testInfo)
    // Un id hors du format Unity : accepté à l'enregistrement, refusé à l'export.
    await seedDocumentWithRetry(request, API_BASE, fixtureId, {
      schemaVersion: '1.2.0',
      nodes: [{ id: 'racine', displayName: 'Racine', speaker: 'E2E', line: 'Réplique' }],
    })
    await openSceneGraphOfFixture(page, fixtureId)
    await expect(page.getByTestId('graph-editor').locator('.react-flow__node')).toHaveCount(1, {
      timeout: E2E_MS.graphCanvas,
    })

    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByTestId('btn-export-unity').click()

    await expect(page.getByTestId('schema-status-badge')).toContainText('1 erreur', { timeout: E2E_MS.ui })
    await expect(page.getByTestId('schema-validation-panel')).toContainText(
      "Une valeur de cette réplique n'est pas acceptée par Unity (identifiant).",
    )
    await expect(page.getByTestId('export-download-banner')).toHaveCount(0)
    await expect(toastText(page, /Scène exportée/i)).toHaveCount(0)
  })
})
