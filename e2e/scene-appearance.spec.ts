/**
 * Apparence et mode Focus (story 20.16) : Papier choisi dans Réglages › Apparence s'applique
 * aussitôt, s'enregistre au compte et revient au rechargement sans passer par Nuit ; A+ du
 * Script agrandit les répliques ; CTRL+\ entre en Focus, ÉCHAP dans un champ ferme le champ
 * et garde le Focus, un second ÉCHAP en sort. Aucun appel LLM.
 */
import { test, expect } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const DEFAULT_APPEARANCE = { theme: 'nuit', fontSize: 19, measure: 72, density: 'confort', motion: 'systeme' }

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Je répare toute la caravane, Maîtresse. *Il essuie ses mains.*',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'END' }],
    },
  ],
}

test.describe('Apparence et mode Focus', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let previousAppearance: unknown = undefined

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-appearance', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const res = await request.get(SETTINGS_URL)
    previousAppearance = res.ok() ? ((await res.json()) as Record<string, unknown>).appearance : undefined
  })

  test.afterEach(async ({ request }) => {
    // Le compte admin local est celui du poste : il retrouve son apparence d'avant.
    await request.put(SETTINGS_URL, { data: { appearance: previousAppearance ?? DEFAULT_APPEARANCE } })
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  test('Papier dans Réglages : appliqué, enregistré au compte, gardé au rechargement sans flash Nuit', async ({ page, request }) => {
    await request.put(SETTINGS_URL, { data: { appearance: DEFAULT_APPEARANCE } })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/reglages?section=apparence')
    const section = page.getByTestId('settings-appearance')
    await expect(section).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.getByRole('button', { name: /Enregistrer|Appliquer|Sauvegarder/ })).toHaveCount(0)

    await section.getByRole('radio', { name: 'Papier' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'papier')
    await expect(page.getByText(/ENREGISTRÉ · \d\d:\d\d/)).toBeVisible({ timeout: E2E_MS.ui })
    await expect
      .poll(async () => ((await (await request.get(SETTINGS_URL)).json()) as { appearance?: { theme?: string } }).appearance?.theme)
      .toBe('papier')

    // Le thème est posé avant le premier rendu React : la première image est déjà Papier.
    // Le script d'`index.html` pose Papier avant que le module ne s'exécute : on l'observe en
    // coupant le module de l'app pour ce chargement.
    await page.route('**/src/main.tsx*', (route) => route.abort())
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'papier')
    await page.unroute('**/src/main.tsx*')
    await page.reload()
    await expect(section).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'papier')
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    // `ui.backgroundPrimary` de Papier (#f5f2ea).
    expect(background).toBe('rgb(245, 242, 234)')
  })

  test('Script : A+ agrandit les répliques ; CTRL+\\ entre en Focus, ÉCHAP dans un champ le garde, un second en sort', async ({ page, request }) => {
    await request.put(SETTINGS_URL, { data: { appearance: DEFAULT_APPEARANCE } })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique Ouverture de Grish/ })
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
    const speech = opening.locator('[data-segment="speech"]').first()
    const sizeOf = () => speech.evaluate((el) => getComputedStyle(el).fontSize)
    expect(await sizeOf()).toBe('19px')

    await page.getByRole('button', { name: 'Agrandir le texte' }).click()
    await expect.poll(sizeOf).toBe('20px')
    await page.getByRole('button', { name: 'Réduire le texte' }).click()
    await expect.poll(sizeOf).toBe('19px')

    await expect(page.getByTestId('scene-binder')).toBeVisible()
    await page.keyboard.press('Control+Backslash')
    await expect(page.getByTestId('scene-binder')).toHaveCount(0)
    await expect(page.getByTestId('scene-focus-status')).toHaveText('FOCUS · ÉCHAP POUR SORTIR')
    await expect(page.getByTestId('scene-header')).toHaveCSS('opacity', '0.4')

    await speech.click()
    const field = opening.getByRole('textbox', { name: 'Réplique de Grish' })
    await expect(field).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(page.getByTestId('scene-focus-status')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('scene-focus-status')).toHaveCount(0)
    await expect(page.getByTestId('scene-binder')).toBeVisible()
  })

  test('mouvement réduit : par le système (« Suivre le système ») ou « Toujours réduire », aucune transition', async ({ page, request }) => {
    await request.put(SETTINGS_URL, { data: { appearance: DEFAULT_APPEARANCE } })
    await page.goto('/reglages?section=apparence')
    const section = page.getByTestId('settings-appearance')
    await expect(section).toBeVisible({ timeout: E2E_MS.ui })
    // Une transition posée en ligne, comme celles des composants : la feuille des tokens l'emporte.
    const probe = () =>
      page.evaluate(() => {
        const el = document.createElement('div')
        el.style.transition = 'opacity var(--dg-motion-slow) ease-out'
        document.body.appendChild(el)
        const duration = getComputedStyle(el).transitionDuration
        el.remove()
        return duration
      })
    expect(await probe()).toBe('0.24s')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(probe).toBe('0s')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(probe).toBe('0.24s')
    await section.getByRole('radio', { name: 'Toujours réduire' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce')
    await expect.poll(probe).toBe('0s')
  })
})
