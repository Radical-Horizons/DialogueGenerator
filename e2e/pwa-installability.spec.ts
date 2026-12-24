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
    await page.reload()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 })
    await page.evaluate(() => {
      ;(window as unknown as { sameTab: boolean }).sameTab = true
    })
    try {
      fs.writeFileSync(swFile, `${original}\n// version suivante\n`)
      // Retour sur l'onglet : l'app cherche elle-même la mise à jour.
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText('Nouvelle version disponible.')).toBeVisible({ timeout: 30_000 })
      expect(await page.evaluate(() => (window as unknown as { sameTab?: boolean }).sameTab)).toBe(true)
    } finally {
      fs.writeFileSync(swFile, original)
    }
  })
})
