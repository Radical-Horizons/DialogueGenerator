import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'

test.describe('PWA installability (prod build smoke)', () => {
  test('enregistre un service worker et expose un manifest', async ({ page, request }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const manifestHref = await page.locator('link[rel="manifest"]').first().getAttribute('href')
    expect(manifestHref).toBeTruthy()

    const manifestUrl = new URL(String(manifestHref), page.url()).toString()
    const manifestRes = await request.get(manifestUrl)
    expect(manifestRes.status()).toBe(200)

    const manifestJson = (await manifestRes.json()) as { icons?: Array<{ src?: string; sizes?: string }> }
    const icons = manifestJson.icons ?? []
    expect(icons.some((i) => i.sizes === '192x192' && typeof i.src === 'string')).toBe(true)
    expect(icons.some((i) => i.sizes === '512x512' && typeof i.src === 'string')).toBe(true)

    // Production build should auto-register via vite-plugin-pwa (injectRegister: 'auto').
    await page.waitForFunction(
      async () => {
        const regs = await navigator.serviceWorker.getRegistrations()
        return regs.length > 0
      },
      { timeout: 15_000 }
    )

    const swScriptUrl = await page.evaluate(async () => {
      const regs = await navigator.serviceWorker.getRegistrations()
      const r = regs[0]
      if (!r) return null
      const sw = r.active ?? r.waiting ?? r.installing
      return sw?.scriptURL ?? null
    })
    expect(swScriptUrl).toBeTruthy()

    const swRes = await request.get(String(swScriptUrl))
    expect(swRes.status()).toBe(200)
  })
  test('nouvelle version déployée : l’onglet ouvert l’annonce sans se recharger', async ({ page }) => {
    const swFile = path.resolve(__dirname, '../frontend/dist/sw.js')
    const original = fs.readFileSync(swFile, 'utf-8')
    // Sans l'API, l'app affiche quand même son cadre : seul le service worker compte ici.
    await page.goto('/')
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 })
    // Une requête encore ouverte (appels du démarrage, coupés par le rechargement) retient l'ancien service worker :
    // le nouveau attendrait sa fin avant de prendre la main.
    await page.waitForLoadState('networkidle')
    await page.reload()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 })
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => {
      ;(window as unknown as { sameTab: boolean }).sameTab = true
    })
    try {
      fs.writeFileSync(swFile, `${original}\n// version suivante\n`)
      // Retour sur l'onglet : l'app cherche elle-même la mise à jour.
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText('Nouvelle version disponible')).toBeVisible({ timeout: 30_000 })
      expect(await page.evaluate(() => (window as unknown as { sameTab?: boolean }).sameTab)).toBe(true)
    } finally {
      fs.writeFileSync(swFile, original)
    }
  })
})

// Service worker coupé : il répondrait à la place du serveur, et le morceau ne manquerait jamais.
test.describe('morceau retiré par un déploiement', () => {
  test.use({ serviceWorkers: 'block' })

  test('la page se recharge une fois, puis le dit ; « Réessayer » la recharge', async ({ page }) => {
    let requests = 0
    const missing = '**/assets/HelpPage-*.js'
    await page.route(missing, (route) => {
      requests += 1
      return route.fulfill({ status: 404, contentType: 'text/html', body: 'introuvable' })
    })
    let loads = 0
    page.on('load', () => (loads += 1))

    // L'Aide demande un compte : la connexion y ramène, et c'est là que le morceau manque.
    await page.goto('/aide')
    await page.getByRole('link', { name: 'Connexion' }).click()
    await page.getByLabel(/nom d'utilisateur/i).fill('admin')
    await page.getByLabel(/mot de passe/i).fill('admin123')
    await page.getByRole('button', { name: /se connecter/i }).click()
    await expect(page.getByRole('alert').getByText("Cet écran n'a pas pu être chargé")).toBeVisible({ timeout: 30_000 })
    expect({ loads, requests }).toEqual({ loads: 2, requests: 2 })

    await page.unroute(missing)
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByTestId('help-page')).toBeVisible({ timeout: 30_000 })
    expect(loads).toBe(3)
  })
})
