/**
 * Sauvegardes des scènes (story 10.3), sur le **vrai serveur** au client LLM factice : une scène
 * archivée puis supprimée revient avec sa fiche et ses versions, et apparaît à l'Accueil sans
 * recharger la page ; récupérée encore, elle reçoit une version et garde son contenu.
 * `node scripts/e2e-dummy-llm.cjs e2e/scene-backup.spec.ts`. Archives : dossier temporaire
 * (`playwright.config.ts`).
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import {
  gotoSceneGraphAndWaitForDocument,
  seedDocumentWithRetry,
  showCardAtFullZoom,
  uniqueE2EDocumentId,
} from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.BACKUP_CAPTURES_DIR

test.describe('Sauvegardes des scènes', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''
  let title = ''
  /** Reste sur le serveur : la bibliothèque n'est jamais vide, l'Accueil montre toujours sa liste. */
  let witnessId = ''
  const documentUrl = (documentId: string) => `${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`
  const url = (suffix = '') => `${documentUrl(id)}${suffix}`
  const sceneDoc = (line: string) => ({
    schemaVersion: '1.2.0',
    title,
    nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line, nextNode: 'END' }],
    scene: { brief: 'Une forge itinérante.' },
  })
  const read = async (request: APIRequestContext) =>
    (await (await request.get(url())).json()) as {
      revision: number
      document: { nodes: Array<{ line: string }>; scene?: { brief?: string } }
    }
  const versions = async (request: APIRequestContext) =>
    ((await (await request.get(url('/versions'))).json()) as { versions: Array<{ origin: string; name: string | null }> })
      .versions
  const nextArchive = (page: Page) =>
    page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/api/v1/scene-backups'),
    )

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-backup', testInfo)}-${Date.now().toString(36)}`
    title = `Le forgeron itinérant ${id.slice(-8)}`
    witnessId = `${id}-temoin`
    await seedDocumentWithRetry(request, API_BASE, witnessId, { ...sceneDoc('Je reste.'), title: `Témoin ${witnessId}` })
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('Approchez.'))
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('Approchez, sans crainte.'))
  })
  test.afterEach(async ({ request }) => {
    await request.delete(url())
    await request.delete(documentUrl(witnessId))
  })

  test('supprimée, elle revient avec sa fiche et ses versions ; présente, elle garde son contenu', async ({ page, request }) => {
    const kept = await versions(request)
    expect(kept.length).toBeGreaterThan(0)

    await page.goto('/reglages?section=sauvegardes')
    await page.getByTestId('settings-backups').waitFor({ timeout: E2E_MS.graphLoad })
    const created = nextArchive(page)
    await page.getByRole('button', { name: 'Sauvegarder maintenant' }).click()
    const response = await created
    expect(response.status()).toBe(201)
    const { id: archiveId } = (await response.json()) as { id: string }
    await expect(page.getByTestId('backups-server')).toContainText('AUJOURD’HUI')
    await expect(page.getByTestId('backups-remote')).toContainText('PAS ENCORE RÉGLÉE')

    expect((await request.delete(url())).ok()).toBe(true)
    expect((await request.get(url())).status()).toBe(404)

    // L'Accueil est lu avant la récupération, par navigation interne : sa liste est en mémoire.
    const home = page.getByTestId('scene-home-item').filter({ hasText: title })
    await page.getByRole('link', { name: /Toutes les scènes|Scènes|Accueil/ }).first().click()
    await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/)
    await expect(page.getByTestId('scene-home-scroll')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(home).toHaveCount(0)
    await page.goBack()

    const archive = page.getByTestId(`backup-archive-${archiveId}`)
    await archive.getByRole('button', { name: /Récupérer une scène/ }).click()
    await archive.getByRole('searchbox').fill(title)
    const row = archive.getByTestId(`backup-scene-${id}`)
    await expect(row).toContainText('ABSENTE DU SERVEUR')
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/section.png` })
    await row.getByRole('button', { name: /Récupérer la scène/ }).click()
    await expect(row).toContainText('REVENUE À')

    const back = await read(request)
    expect(back.document.nodes[0].line).toBe('Approchez, sans crainte.')
    expect(back.document.scene?.brief).toBe('Une forge itinérante.')
    expect(await versions(request)).toEqual(kept)

    await page.goForward()
    await expect(home).toHaveCount(1, { timeout: E2E_MS.ui })
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/accueil.png` })
    await page.goBack()

    // Encore présente et modifiée : son contenu ne bouge pas, l'état d'alors rejoint ses versions.
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('Partez.'))
    const before = await read(request)
    await archive.getByRole('button', { name: /Récupérer une scène/ }).click()
    await archive.getByRole('searchbox').fill(title)
    await row.getByRole('button', { name: /Ajouter à ses versions/ }).click()
    await expect(row).toContainText('DANS SES VERSIONS')
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/version.png` })
    const after = await read(request)
    expect(after.revision).toBe(before.revision)
    expect(after.document.nodes[0].line).toBe('Partez.')
    expect((await versions(request)).filter((version) => version.origin === 'backup')).toHaveLength(1)

    await row.getByRole('link', { name: /Ouvrir la scène/ }).click()
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${id}`))
  })

  test('récupérée pendant qu’un onglet la tient ouverte : l’onglet garde son texte, l’état récupéré est dans Versions', async ({ page, request }) => {
    const { id: archiveId } = (await (await request.post(`${API_BASE}/api/v1/scene-backups`)).json()) as { id: string }
    // La scène avance après la sauvegarde, puis l'onglet l'ouvre et elle disparaît sous lui.
    const ahead = sceneDoc('Approchez, je vous attendais.')
    ahead.nodes[0].nextNode = 'N1'
    ahead.nodes.push({ id: 'N1', title: 'Suite', speaker: 'Grish', line: 'Écrit après la sauvegarde.', nextNode: 'END' })
    await seedDocumentWithRetry(request, API_BASE, id, ahead)
    await gotoSceneGraphAndWaitForDocument(page, id)
    expect((await request.delete(url())).ok()).toBe(true)
    const recovered = await request.post(
      `${API_BASE}/api/v1/scene-backups/${encodeURIComponent(archiveId)}/scenes/${encodeURIComponent(id)}/recover`,
    )
    expect(recovered.ok()).toBe(true)
    expect((await read(request)).document.nodes.map(({ line }) => line)).toEqual(['Approchez, sans crainte.'])

    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('dialogue-line-read').click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('Vous voilà.')

    const lines = async () => (await read(request)).document.nodes.map(({ line }) => line)
    await expect.poll(lines, { timeout: E2E_MS.documentLoad }).toEqual(['Vous voilà.', 'Écrit après la sauvegarde.'])
    await expect(page.getByTestId('scene-toast-region').getByTestId('scene-toast')).toContainText('RÉCUPÉRÉE D’UNE SAUVEGARDE')
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/onglet.png` })
    expect((await versions(request)).map(({ origin }) => origin)).toContain('recovery')
  })

  test('au téléphone, la section tient dans l’écran', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/reglages?section=sauvegardes')
    const create = page.getByRole('button', { name: 'Sauvegarder maintenant' })
    const created = nextArchive(page)
    await create.click({ timeout: E2E_MS.graphLoad })
    const { id: archiveId } = (await (await created).json()) as { id: string }
    const toggle = page.getByTestId(`backup-archive-${archiveId}`).getByRole('button', { name: /Récupérer une scène/ })
    await toggle.click()
    await page.getByRole('searchbox').fill(title)
    await expect(page.getByTestId(`backup-scene-${id}`)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    for (const target of [create, toggle, page.getByRole('searchbox')]) {
      expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/telephone.png`, fullPage: true })
  })
})
