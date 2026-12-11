/**
 * Story 20.26 lot A : Accueil des scènes. On ouvre une scène en vue Jouer, on revient à
 * l'Accueil : sa ligne montre extrait, comptes et distribution, « REPRENDRE » la nomme avec sa
 * position, et ↵ la rouvre dans la vue où elle a été laissée. Aucun appel LLM.
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

test.describe('Accueil des scènes (story 20.26 lot A)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('ouvrir une scène, revenir à l’Accueil : « REPRENDRE » la nomme, ↵ y ramène', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-home', testInfo)
    const title = `Accueil e2e ${id}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge, voyageuse.',
          choices: [
            { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' },
            { choiceId: 'c-2', text: '' },
          ],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante.', choices: [] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=jouer`)
    await expect(page.getByTestId('play-view')).toBeVisible({ timeout: E2E_MS.graphLoad })

    await page.getByRole('link', { name: 'TOUTES LES SCÈNES' }).click()
    const home = page.getByTestId('scene-home')
    await expect(home).toBeVisible()
    await expect(home.getByTestId('scene-home-summary')).toContainText(/SCÈNES? · \d[\d ]* RÉPLIQUES?/)

    const row = home.getByTestId('scene-home-item').filter({ hasText: title })
    await expect(row.getByTestId('scene-home-excerpt')).toHaveText('« Bienvenue à la forge, voyageuse. »')
    await expect(row.getByTestId('scene-home-meta')).toContainText(/^2 RÉPLIQUES · 1 SUITE À ÉCRIRE · 1 RÉPONSE VIDE · MODIFIÉE /)
    await expect(row.getByTestId('scene-home-cast')).toContainText('Forgeron')

    const resume = home.getByTestId('scene-home-resume')
    await expect(resume).toContainText(title)
    await expect(resume).toContainText('réponse 01, fin')
    await expect(resume).toContainText(/LAISSÉE À \d\d:\d\d/)

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`scene=${id}&vue=jouer`))
    await expect(page.getByTestId('play-view')).toBeVisible({ timeout: E2E_MS.graphLoad })
  })
})
