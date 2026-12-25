/**
 * Évolution de l'usage (story 13.2), sur le vrai serveur et son client factice : écarts, graphiques au
 * clavier et au doigt, tableaux, export CSV, Réglages et téléphone. Les appels sont écrits dans le dossier
 * temporaire du serveur e2e (`LLM_USAGE_DIR`), à midi à l'horloge du poste.
 * `node scripts/e2e-dummy-llm.cjs e2e/usage-evolution.spec.ts`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, type Locator, type Page } from '@playwright/test'

import { E2E_MS } from './timeouts'

/** Même dossier que `playwright.config.ts`. */
const USAGE_DIR = path.join(os.tmpdir(), `dialogue-generator-e2e-usage-${process.env.E2E_API_PORT || '4243'}`)
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.USAGE_CAPTURES_DIR
const MODELS = ['modele-cher', 'modele-moyen', 'modele-bon-marche', 'modele-d', 'modele-e']
/** Deux jours sans aucun appel, un jour qui n'a que des échecs (rangs depuis aujourd'hui). */
const EMPTY_DAYS = [5, 6]
const FAILED_DAY = 4

test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')

/** Trente jours et les trente d'avant : quatre appels par jour, deux comptes, cinq modèles. */
function seedUsage(): { calls: number; camille: number } {
  const records = Array.from({ length: 60 }, (_, ago) => ago)
    .filter((ago) => !EMPTY_DAYS.includes(ago))
    .flatMap((ago) =>
      Array.from({ length: 4 }, (_, index) => {
        const moment = new Date()
        moment.setHours(12, index, 0, 0)
        moment.setDate(moment.getDate() - ago)
        const success = ago !== FAILED_DAY && !(index === 3 && ago % 9 === 0)
        const rank = (ago + index) % MODELS.length
        return {
          request_id: `e2e-${ago}-${index}`,
          call_id: `e2e-call-${ago}-${index}`,
          timestamp: moment.toISOString(),
          model_name: MODELS[rank],
          prompt_tokens: 12_000,
          completion_tokens: 800,
          total_tokens: 12_800,
          estimated_cost: 0.05 / (rank + 1),
          duration_ms: ago < 30 ? 9_000 + 500 * ((ago * 7) % 13) + index * 100 : 8_000,
          success,
          error_message: success ? null : 'délai dépassé',
          endpoint: 'unknown',
          action: 'continuation',
          k_variants: 1,
          billable_user_id: index === 0 ? 'camille' : 'admin',
          ago,
        }
      }),
    )
  fs.rmSync(USAGE_DIR, { recursive: true, force: true })
  fs.mkdirSync(USAGE_DIR, { recursive: true })
  const byDay = new Map<string, unknown[]>()
  for (const { ago: _ago, ...record } of records) {
    const day = record.timestamp.slice(0, 10)
    byDay.set(day, [...(byDay.get(day) ?? []), record])
  }
  for (const [date, dayRecords] of byDay) {
    fs.writeFileSync(path.join(USAGE_DIR, `usage_${date}.json`), JSON.stringify({ date, records: dayRecords }))
  }
  const shown = records.filter(({ ago }) => ago < 30)
  return { calls: shown.length, camille: shown.filter((one) => one.billable_user_id === 'camille').length }
}

const usage = (page: Page) => page.getByRole('region', { name: 'Usage et coûts' })
const figures = (page: Page) => page.getByRole('region', { name: 'Appels de la période' })
const plot = (page: Page, name: string) => page.getByRole('slider', { name })
const historyCount = (page: Page) => page.getByTestId('usage-history-count')
const DURATION = 'Durée médiane par jour'
const CALLS = 'Appels et échecs par jour'
const COST = 'Coût par jour et par modèle'

const capture = async (page: Page, name: string) => {
  if (!CAPTURES_DIR) return
  for (const theme of ['nuit', 'papier']) {
    await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme)
    await page.screenshot({ path: path.join(CAPTURES_DIR, `${name}-${theme}.png`) })
  }
}

/** La bulle du jour tient dans son graphique. */
async function expectTipInside(chart: Locator) {
  const box = (await chart.boundingBox())!
  const tip = (await chart.getByRole('tooltip').boundingBox())!
  expect(tip.x).toBeGreaterThanOrEqual(box.x - 0.5)
  expect(tip.x + tip.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
}

/** Le doigt fait défiler la page en partant du graphique : un vrai geste, que `touchscreen.tap` ne sait pas faire. */
async function swipeUp(page: Page, chart: Locator) {
  const box = (await chart.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2, y: box.y + 100 - dy }],
    })
  await touch('touchStart', 0)
  for (let dy = 10; dy <= 80; dy += 10) await touch('touchMove', dy)
  await touch('touchEnd', 80)
  await cdp.detach()
}

async function exportRows(page: Page): Promise<{ name: string; bytes: Buffer; rows: string[][] }> {
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter en CSV' }).click()
  const download = await downloading
  const bytes = fs.readFileSync(await download.path())
  const rows = bytes.toString('utf-8').replace(/^\uFEFF/, '').trim().split('\r\n').map((line) => line.split(';'))
  return { name: download.suggestedFilename(), bytes, rows }
}

test.describe('Usage et coûts — évolution', () => {
  let seeded = { calls: 0, camille: 0 }

  test.beforeEach(() => {
    seeded = seedUsage()
  })
  test.afterEach(() => {
    fs.rmSync(USAGE_DIR, { recursive: true, force: true })
  })

  test('écarts, graphiques au clavier, tableau, filtre et export sur les mêmes appels', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1300 })
    await page.goto('/usage')
    await expect(figures(page)).toContainText('sur la période d’avant', { timeout: E2E_MS.graphLoad })
    await expect(figures(page)).toContainText(`${seeded.calls}`)
    await expect(historyCount(page)).toContainText(`${seeded.calls} APPELS`)
    await expect(page.getByText('Autres modèles (2)')).toBeVisible()

    const duration = plot(page, DURATION)
    await duration.focus()
    await expect(duration.getByRole('tooltip')).toContainText('3 réussis')
    for (let step = 0; step < FAILED_DAY; step++) await page.keyboard.press('ArrowLeft')
    await expect(duration.getByRole('tooltip')).toContainText('aucun appel réussi')
    await page.keyboard.press('ArrowLeft')
    await expect(duration.getByRole('tooltip')).toContainText(/aucun appel$/)
    await expect(duration).toHaveAttribute('aria-valuetext', /, aucun appel$/)
    await page.keyboard.press('Home')
    await expectTipInside(duration)
    await page.keyboard.press('End')
    await expectTipInside(duration)

    const cost = plot(page, COST)
    const box = (await cost.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.52, box.y + 60)
    await expect(cost.getByRole('tooltip')).toContainText('$')
    await expectTipInside(cost)
    await capture(page, 'evolution')

    await page.getByRole('button', { name: `Voir en tableau : ${CALLS}` }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    const table = page.getByRole('region', { name: CALLS })
    await expect(table).toBeFocused()
    await expect(table.getByRole('row')).toHaveCount(31)
    await expect(table.getByRole('row').nth(1 + FAILED_DAY)).toContainText(/100,0/)
    for (const name of [DURATION, COST]) await page.getByRole('button', { name: `Voir en tableau : ${name}` }).click()
    await capture(page, 'evolution-tableaux')

    await page.getByLabel('COMPTE').selectOption({ label: 'camille' })
    await expect(historyCount(page)).toContainText(`${seeded.camille} APPELS`)
    await expect(figures(page)).toContainText(`${seeded.camille}`)
    const { name, bytes, rows } = await exportRows(page)
    expect(name).toMatch(/^usage-ia_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/)
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(rows[0].slice(0, 6)).toEqual(['Date', 'Action', 'Modèle', 'Compte', 'Scène', 'Réplique'])
    expect(rows).toHaveLength(1 + seeded.camille)
    expect(new Set(rows.slice(1).map((row) => row[3]))).toEqual(new Set(['camille']))
    // L'heure écrite est celle du poste : les appels sont partis à midi.
    expect(rows.slice(1).every((row) => row[0].endsWith(' 12:00:00'))).toBe(true)
    const total = rows.slice(1).reduce((sum, row) => sum + Number(row[9].replace(',', '.')), 0)
    await expect(figures(page)).toContainText(total.toFixed(2).replace('.', ','))
  })

  test('un modèle filtré : sans légende ; aucun appel : export inactif', async ({ page }) => {
    await page.goto('/usage')
    await expect(plot(page, COST)).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.getByLabel('MODÈLE', { exact: true }).selectOption({ label: MODELS[0] })
    await expect(page.getByText('Autres modèles (2)')).toHaveCount(0)
    await expect(plot(page, COST)).toBeVisible()
    await page.getByLabel('DU', { exact: true }).fill('2020-01-01')
    await page.getByLabel('AU', { exact: true }).fill('2020-01-02')
    await expect(page.getByTestId('usage-empty')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Exporter en CSV' })).toBeDisabled()
  })

  test('Réglages : aucun débordement horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1300 })
    await page.goto('/reglages?section=modeles')
    await expect(plot(page, COST)).toBeVisible({ timeout: E2E_MS.graphLoad })
    expect(await usage(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    await usage(page).evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await capture(page, 'evolution-reglages')
  })
})

test.describe('Usage et coûts — évolution au téléphone', () => {
  test.use({ viewport: { width: 375, height: 1500 }, hasTouch: true })

  test('un jour au doigt, sa bulle dans le graphique, aucun débordement', async ({ page }) => {
    seedUsage()
    await page.goto('/usage')
    const calls = plot(page, CALLS)
    await expect(calls).toBeVisible({ timeout: E2E_MS.graphLoad })
    for (const share of [0.02, 0.45, 0.55, 0.98]) {
      await calls.scrollIntoViewIfNeeded()
      const box = (await calls.boundingBox())!
      await page.touchscreen.tap(box.x + box.width * share, box.y + 70)
      await expect(calls.getByRole('tooltip')).toContainText(/appel/)
      await expectTipInside(calls)
    }
    await swipeUp(page, calls)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    expect(await usage(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    for (const name of [`Voir en tableau : ${COST}`, 'Exporter en CSV']) {
      expect((await page.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await capture(page, 'evolution-telephone')
    await page.getByRole('button', { name: `Voir en tableau : ${COST}` }).click()
    expect(await usage(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    fs.rmSync(USAGE_DIR, { recursive: true, force: true })
  })
})
