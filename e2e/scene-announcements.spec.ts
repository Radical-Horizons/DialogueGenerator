/**
 * Annonces au lecteur d'écran (story 14.4) : une génération, un échec et un toast se lisent une fois
 * chacun, tiroir ouvert compris, sans qu'aucune autre zone de la page ne les répète. Jobs simulés,
 * aucun appel LLM.
 */
import { test, expect, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { listen } from './helpers/voice'
import { completeEvent, draftEvent, mockWriteSlotJobs, singleNodeResult, type WriteSlotJobMock } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    { id: 'START', speaker: 'Personnage A', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Montrez-moi.' }] },
  ],
}
const GENERATED = 'node-voice-e2e'

test.describe('Annonces au lecteur d’écran', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let jobs: WriteSlotJobMock

  test.beforeEach(async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    fixtureId = uniqueE2EDocumentId('e2e-scene-voice', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    jobs = await mockWriteSlotJobs(page, {
      progressive: true,
      hold: true,
      events: () => [draftEvent('Voici'), draftEvent('Voici la lame.')],
    })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) throw new Error(`Cleanup DELETE failed ${res.status()}`)
  })

  async function startGeneration(page: Page) {
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click()
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /Générer une réplique/i }).click()
    const slot = card.getByTestId('card-write-slot')
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    await expect(slot.getByTestId('write-slot-draft')).toContainText('Voici la lame.', { timeout: E2E_MS.graphField })
    return slot
  }

  /** Ce qui parle de génération ; les annonces de chargement de la page n'en font pas partie. */
  const about = (spoken: string[]) => spoken.filter((text) => /génération|générée|écriture|reçu|échec|suite/i.test(text))

  for (const drawer of [false, true]) {
    test(`génération : début et fin, une fois chacun${drawer ? ', tiroir ouvert' : ''}`, async ({ page }) => {
      const spoken = await listen(page)
      await startGeneration(page)
      if (drawer) {
        await page.getByTestId('scene-context-count').click()
        await expect(page.getByRole('dialog', { name: 'Contexte de génération' })).toBeVisible()
        await expect(page.locator('[inert]').getByTestId('scene-header')).toBeAttached()
      }
      jobs.append(
        0,
        completeEvent(singleNodeResult('START', { id: GENERATED, speaker: 'Personnage A', line: 'Voici la lame.' }, { choiceIndex: 0 })),
      )
      await expect(page.locator(`.react-flow__node[data-id="${GENERATED}"]`)).toBeAttached({ timeout: E2E_MS.graphField })
      await page.waitForTimeout(E2E_MS.viewSettle)
      expect(about(await spoken())).toEqual(['Génération en cours', 'Réplique générée'])
    })
  }

  test('génération interrompue, puis en échec : une annonce chacune', async ({ page }) => {
    const spoken = await listen(page)
    const slot = await startGeneration(page)
    await slot.getByTestId('write-slot-interrupt').click()
    await expect(slot).toHaveAttribute('data-slot-status', 'interrupted', { timeout: E2E_MS.short })
    await slot.getByTestId('write-slot-discard').click()
    await slot.getByTestId('write-slot-instructions').press('Control+Enter')
    await expect(slot).toHaveAttribute('data-slot-status', 'streaming', { timeout: E2E_MS.ui })
    jobs.append(1, { type: 'error', message: 'Le modèle ne répond pas' })
    await expect(slot).toHaveAttribute('data-slot-status', 'error', { timeout: E2E_MS.graphField })
    await page.waitForTimeout(E2E_MS.viewSettle)
    const heard = about(await spoken())
    expect(heard.slice(0, 3)).toEqual(['Génération en cours', 'Génération interrompue', 'Génération en cours'])
    expect(heard).toHaveLength(4)
    expect(heard[3]).toMatch(/^Échec de la génération : .*Le modèle ne répond pas/)
  })

  test('toast : lu une fois', async ({ page }) => {
    const spoken = await listen(page)
    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('scene-toast')).toBeVisible({ timeout: E2E_MS.ui })
    await page.waitForTimeout(E2E_MS.viewSettle)
    expect((await spoken()).filter((text) => /supprimée/.test(text))).toEqual(['Réplique supprimée'])
  })
})
