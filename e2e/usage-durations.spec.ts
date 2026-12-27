/**
 * Usage et coûts (story 13.1), sur le vrai serveur et son client factice : durées, tri de toute la
 * période, lien vers la réplique, réplique supprimée, invité. Le client factice n'inscrit aucun
 * usage : les appels sont écrits dans le dossier temporaire du serveur e2e (`LLM_USAGE_DIR`).
 * `node scripts/e2e-dummy-llm.cjs e2e/usage-durations.spec.ts`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, type Page } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Même dossier que `playwright.config.ts`. */
const USAGE_DIR = path.join(os.tmpdir(), `dialogue-generator-e2e-usage-${process.env.E2E_API_PORT || '4243'}`)
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.USAGE_CAPTURES_DIR
const MODEL = 'modele-e2e'
const LONGEST_MS = 61_000

test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')

/** Soixante suites (deux pages), une par minute ; la plus longue est la plus ancienne. */
function seedUsage(sceneId: string) {
  const now = Date.now()
  const call = (index: number, extra: Record<string, unknown> = {}) => ({
    request_id: `e2e-${index}`,
    call_id: `e2e-call-${index}`,
    timestamp: new Date(now - index * 60_000).toISOString(),
    model_name: MODEL,
    prompt_tokens: 12_000,
    completion_tokens: 800,
    total_tokens: 12_800,
    estimated_cost: 0.04,
    duration_ms: 1_000 * (index + 1),
    success: true,
    endpoint: 'unknown',
    action: 'continuation',
    k_variants: 1,
    billable_user_id: 'admin',
    ...extra,
  })
  const records = [
    ...Array.from({ length: 59 }, (_, index) => call(index)),
    call(59, { duration_ms: LONGEST_MS, dialogue_id: sceneId, node_id: 'N1' }),
    // Variante gardée : sans rang, elle passerait pour une option écartée, absente de la scène.
    call(60, {
      duration_ms: LONGEST_MS - 500, action: 'variant', dialogue_id: sceneId, node_id: 'N2', option_rank: 2, option_count: 2,
    }),
    call(61, { duration_ms: 400, action: 'lot', success: false, interrupted: true }),
    call(62, { duration_ms: 300, action: null, success: false, error_message: 'délai dépassé' }),
  ]
  fs.rmSync(USAGE_DIR, { recursive: true, force: true })
  fs.mkdirSync(USAGE_DIR, { recursive: true })
  const byDay = new Map<string, unknown[]>()
  for (const record of records) {
    const day = record.timestamp.slice(0, 10)
    byDay.set(day, [...(byDay.get(day) ?? []), record])
  }
  for (const [date, dayRecords] of byDay) {
    fs.writeFileSync(path.join(USAGE_DIR, `usage_${date}.json`), JSON.stringify({ date, records: dayRecords }))
  }
}

const sceneDoc = (title: string) => ({
  schemaVersion: '1.1.0',
  title,
  nodes: [
    { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Tu reviens ?', choices: [
      { choiceId: 'a', text: 'Oui.', targetNode: 'N1' },
      { choiceId: 'b', text: 'Non.', targetNode: 'N2' },
    ] },
    { id: 'N1', title: 'Le prix', speaker: 'Grish', line: 'Cent pièces.', choices: [] },
    { id: 'N2', title: 'Le refus', speaker: 'Grish', line: 'Alors sortez.', choices: [] },
  ],
})

const history = (page: Page) => page.getByRole('table', { name: 'Historique des appels' })
const capture = async (page: Page, name: string) => {
  if (CAPTURES_DIR) await page.screenshot({ path: path.join(CAPTURES_DIR, `${name}.png`), fullPage: true })
}

test.describe('Usage et coûts — durées', () => {
  let id = ''

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-usage', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc('La dette'))
    seedUsage(id)
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    fs.rmSync(USAGE_DIR, { recursive: true, force: true })
  })

  test('chiffres, tri par durée de toute la période, lien vers la réplique', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/usage')
    const figures = page.getByRole('region', { name: 'Appels de la période' })
    await expect(figures).toContainText('63', { timeout: E2E_MS.graphLoad })
    await expect(figures).toContainText('61 réussis')
    const actions = page.getByRole('table', { name: "DURÉE PAR TYPE D'ACTION" })
    for (const label of ['Suite', 'Variante', 'Lot', 'Autre']) {
      await expect(actions.getByRole('cell', { name: label, exact: true })).toBeVisible()
    }
    await expect(page.getByTestId('usage-history-count')).toHaveText(/PAGE 1 SUR 2 · 63 APPELS/)
    await expect(history(page).getByRole('link')).toHaveCount(0)
    await capture(page, 'usage-nuit')

    // Les plus longs sont en page 2 par date : le tri porte sur la période, et ramène à la page 1.
    await page.getByRole('button', { name: 'Suivant' }).click()
    await expect(page.getByTestId('usage-history-count')).toHaveText(/PAGE 2 SUR 2/)
    await history(page).getByRole('button', { name: 'DURÉE' }).click()
    await expect(page.getByTestId('usage-history-count')).toHaveText(/PAGE 1 SUR 2/)
    const first = history(page).getByRole('row').nth(1)
    await expect(first).toContainText('61,0')
    await capture(page, 'usage-tri-duree')

    await first.getByRole('link', { name: /La dette · Le prix/ }).click()
    await expect(page).toHaveURL(new RegExp(`scene=${id}&vue=graphe`))
    await expect(page.locator('.react-flow__node[data-id="N1"].selected')).toBeVisible({ timeout: E2E_MS.graphLoad })
  })

  test('réplique supprimée : dite, sans lien ; compte sans appel : écran vide', async ({ page, request }) => {
    const url = `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`
    const { document, revision } = (await (await request.get(url)).json()) as {
      document: { nodes: Array<{ id: string; choices?: Array<{ targetNode?: string }> }> }
      revision: number
    }
    document.nodes = document.nodes.filter((node) => node.id !== 'N1')
    document.nodes[0].choices![0].targetNode = 'END'
    expect((await request.put(url, { data: { document, revision } })).ok()).toBe(true)

    await page.goto('/usage')
    await history(page).getByRole('button', { name: 'DURÉE' }).click({ timeout: E2E_MS.graphLoad })
    const rows = history(page).getByRole('row')
    await expect(rows.nth(1)).toContainText('Réplique absente de la scène')
    await expect(rows.nth(1).getByRole('link')).toHaveCount(0)
    await expect(rows.nth(2).getByRole('link', { name: /La dette · Le refus/ })).toBeVisible()

    await page.getByLabel('DU', { exact: true }).fill('2020-01-01')
    await page.getByLabel('AU', { exact: true }).fill('2020-01-02')
    await expect(page.getByTestId('usage-empty')).toHaveText('Aucun appel pour cette période, ce modèle et ce compte.')
    await capture(page, 'usage-vide')
  })

  test('téléphone et Réglages : aucun débordement horizontal', async ({ page }) => {
    for (const [name, width, address] of [
      ['telephone', 375, '/usage'],
      ['reglages', 1280, '/reglages?section=modeles'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(address)
      const screen = page.getByRole('region', { name: 'Usage et coûts' })
      await expect(history(page)).toBeVisible({ timeout: E2E_MS.graphLoad })
      expect(await screen.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      if (!CAPTURES_DIR) continue
      await page.setViewportSize({ width, height: 1900 })
      await screen.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await capture(page, `usage-${name}`)
      await page.evaluate(() => (document.documentElement.dataset.theme = 'papier'))
      await capture(page, `usage-${name}-papier`)
    }
  })
})

test.describe('Usage et coûts — invité', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('ni entrée ni lecture ; par l’URL, « Cet écran demande un compte. »', async ({ page }) => {
    const reads: string[] = []
    page.on('request', (request) => {
      if (/\/api\/v1\/(llm-usage|costs)\//.test(request.url())) reads.push(request.url())
    })
    await page.goto('/scene')
    await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.graphLoad })
    // Le pied du classeur porte ces entrées pour un compte : la connexion prend leur place.
    await expect(page.getByRole('link', { name: 'Connexion' }).first()).toBeVisible()
    for (const entry of ["Profils d'auteur", 'Usage et coûts']) {
      await expect(page.getByRole('link', { name: entry })).toHaveCount(0)
    }

    await page.goto('/usage')
    await expect(page.getByRole('heading', { name: 'Cet écran demande un compte.' })).toBeVisible({ timeout: E2E_MS.ui })
    expect(reads).toEqual([])
  })
})
