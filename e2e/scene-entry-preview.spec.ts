/**
 * Aperçu d'une fiche du GDD depuis la fiche de scène : le catalogue ne charge que les noms, le
 * contenu se demande à l'ouverture. GDD et routes sont ceux du vrai serveur.
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { sceneDoc } from './helpers/gddSearch'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const CAPTURES_DIR = process.env.E2E_CAPTURES_DIR

test('ouvrir une fiche liée : seuls les noms au chargement, le texte à la demande', async ({ page, request }, testInfo) => {
  const listed = await request.get(`${API_BASE}/api/v1/context/species?fields=index`)
  const { species } = (await listed.json()) as { species: Array<{ name: string }> }
  const { name } = species[0]
  const id = uniqueE2EDocumentId('e2e-entry-preview', testInfo)
  const doc = sceneDoc('Aperçu e2e')
  await seedDocumentWithRetry(request, API_BASE, id, {
    ...doc,
    scene: { ...doc.scene, linkedEntries: [{ category: 'species', name, mode: 'full', entryId: null }] },
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  const lists: string[] = []
  page.on('request', (sent) => {
    const url = new URL(sent.url())
    if (/\/context\/(characters|locations|items|species|communities)$/.test(url.pathname)) lists.push(url.search)
  })

  await page.goto(`/scene?scene=${encodeURIComponent(id)}`)
  const sheet = page.getByRole('region', { name: 'Fiche de scène' })
  const unfold = sheet.locator('button[aria-expanded="false"]').first()
  await expect(sheet).toBeVisible({ timeout: E2E_MS.graphLoad })
  if (await unfold.isVisible()) await unfold.click()
  const opener = sheet.getByRole('button', { name: `Aperçu de ${name}`, exact: true })
  await expect(opener).toBeVisible({ timeout: E2E_MS.graphLoad })

  const whole = page.waitForResponse((response) => response.url().includes(`/context/species/${encodeURIComponent(name)}`))
  await opener.click()
  expect((await whole).status()).toBe(200)
  const preview = page.getByRole('dialog', { name: `Aperçu de la fiche ${name}` })
  await expect(preview.getByText('Chargement de la fiche…')).toHaveCount(0)
  await expect(preview.locator('p')).toHaveText(/\S.{30,}/)
  if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/apercu-fiche.png`, clip: { x: 0, y: 0, width: 1440, height: 620 } })
  await preview.getByRole('button', { name: 'Ouvrir la fiche' }).click()
  await expect(page.getByRole('dialog', { name: `Fiche ${name}` })).toBeVisible()

  expect(lists.length).toBeGreaterThan(0)
  expect(lists.every((search) => search === '?fields=index')).toBe(true)
  await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
})
