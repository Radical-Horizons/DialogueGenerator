/**
 * Comparer deux répliques (story 12.2, board `Comparer`) : barre de sélection du Graphe, menu d'une
 * carte, en-tête d'un bloc du Script et palette ; parcours au clavier, « aller à », invité. La
 * fenêtre ne fait que lire : aucun enregistrement ne part. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.COMPARE_CAPTURES_DIR

const NODES = [
  {
    id: 'START',
    title: 'La masse levée',
    speaker: 'Forgeron',
    line: '*Il retient sa masse au-dessus de l’enclume.* Posez votre anneau, votre lame, et reculez.',
    choices: [
      { choiceId: 's-1', text: 'Je pose l’anneau.', targetNode: 'node-refus', test: 'Raison+Artisanat:12' },
      { choiceId: 's-2', text: 'Et si je garde la lame ?', targetNode: 'node-seuil' },
    ],
  },
  {
    id: 'node-refus',
    title: 'Le refus du forgeron',
    speaker: 'Forgeron',
    line: '*Il retient sa masse au-dessus de l’enclume.* Posez votre lame, votre anneau, et partez.',
    consequences: { flag: 'FORGE_REFUS' },
    choices: [
      { choiceId: 'r-1', text: 'Je pose l’anneau.', test: 'Raison+Artisanat:14' },
      { choiceId: 'r-2', text: 'Et si je garde la lame ?' },
      { choiceId: 'r-3', text: 'Vous tremblez.' },
    ],
  },
  { id: 'node-seuil', title: 'Sur le seuil', speaker: 'Apprentie', line: 'Une cicatrice barre la porte.', choices: [{ choiceId: 'p-1', text: 'Entrer.' }] },
]

async function seed(request: APIRequestContext, testInfo: TestInfo) {
  const id = uniqueE2EDocumentId('e2e-scene-compare', testInfo)
  await seedDocumentWithRetry(request, API_BASE, id, { schemaVersion: '1.2.0', title: `Comparer e2e ${id}`, nodes: NODES })
  return id
}

async function remove(request: APIRequestContext, id: string) {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
  }
}

const picker = (page: Page) => page.getByRole('dialog', { name: 'Comparer avec une autre réplique' })
const comparison = (page: Page) => page.getByRole('dialog', { name: 'Comparer deux répliques' })
const card = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
const block = (page: Page, title: string) => page.getByRole('article', { name: `Réplique ${title} de Forgeron` })
const focusInside = (page: Page) =>
  page.evaluate(() => Boolean(document.activeElement?.closest('[aria-modal="true"]')))

async function capture(page: Page, dialog: Locator, name: string) {
  if (!CAPTURES_DIR) return
  for (const theme of ['nuit', 'papier']) {
    await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme)
    await dialog.screenshot({ path: `${CAPTURES_DIR}/${name}-${theme}.png` })
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'nuit'))
}

async function selectTwoCards(page: Page) {
  await expect(card(page, 'START')).toBeVisible({ timeout: E2E_MS.graphLoad })
  await page.waitForTimeout(E2E_MS.viewSettle)
  await card(page, 'START').getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
  await expect(page.getByTestId('batch-compare')).toHaveCount(0)
  await card(page, 'node-refus').getByTestId('text-card-header').click({ position: { x: 4, y: 4 }, modifiers: ['Shift'] })
}

test.describe('Comparer deux répliques', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''
  test.beforeEach(async ({ page, request }, testInfo) => {
    id = await seed(request, testInfo)
    await page.setViewportSize({ width: 1440, height: 900 })
  })
  test.afterEach(async ({ request }) => remove(request, id))

  test('Graphe : deux cartes, « Comparer », mots soulignés ; « aller à » et ÉCHAP', async ({ page }) => {
    const writes: string[] = []
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await selectTwoCards(page)
    page.on('request', (request) => {
      if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`)
    })
    const compare = page.getByRole('button', { name: 'Comparer', exact: true })
    await compare.click()
    const dialog = comparison(page)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('status')).toHaveText(/^\d LIGNES DIFFÉRENTES SUR 7$/)
    const line = dialog.locator('[data-row="RÉPLIQUE"]')
    await expect(line.getByRole('rowheader')).toContainText('DIFFÉRENT')
    await expect(line.getByRole('cell').nth(0).locator('mark').last()).toHaveText('reculez')
    await expect(line.getByRole('cell').nth(1).locator('mark').last()).toHaveText('partez')
    await expect(dialog.locator('[data-row="LOCUTEUR"]')).toContainText('IDENTIQUE')
    await expect(dialog.locator('[data-row="RÉPONSE 03"]')).toContainText('Pas de réponse 03')
    await expect(dialog.locator('[data-row="RÉPONSE 03"]')).toContainText('SEULEMENT ICI')
    await capture(page, dialog, 'comparer-differences')

    // Rien n'atteint la scène : ni suppression, ni lentille, ni palette.
    for (const key of ['Delete', 'l', 'Control+k']) await page.keyboard.press(key)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(compare).toBeFocused()
    await expect(page.locator('.react-flow__node [data-card="text"]')).toHaveCount(3)
    await expect(page.getByTestId('scene-palette')).toHaveCount(0)

    await compare.click()
    await dialog.getByRole('button', { name: 'Aller à « Le refus du forgeron »' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(card(page, 'node-refus')).toBeFocused()
    expect(writes).toEqual([])
  })

  test('menu d’une carte : liste, puis la même fenêtre ; le focus revient à la carte', async ({ page }) => {
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(card(page, 'START')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.waitForTimeout(E2E_MS.viewSettle)
    await card(page, 'START').getByTestId('text-card-header').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Comparer avec…' }).click()
    await expect(picker(page).getByRole('option')).toHaveCount(2)
    await picker(page).getByRole('option', { name: /Sur le seuil/ }).click()
    await expect(comparison(page)).toBeVisible()
    await comparison(page).getByRole('button', { name: /^Fermer/ }).click()
    await expect(card(page, 'START')).toBeFocused()
  })

  test('Script, au clavier seul : chercher sans accent, choisir, TAB dedans, ÉCHAP rend le focus', async ({ page }) => {
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opener = block(page, 'La masse levée').getByRole('button', { name: 'Comparer avec…' })
    await expect(opener).toBeVisible({ timeout: E2E_MS.graphLoad })
    await opener.focus()
    await page.keyboard.press('Enter')
    const field = picker(page).getByRole('combobox')
    await expect(field).toBeFocused()
    await capture(page, picker(page), 'comparer-liste')
    await page.keyboard.type('zzz')
    await expect(picker(page)).toContainText('Aucune autre réplique ne contient « zzz ».')
    await field.fill('')
    await page.keyboard.type('CICATRICE')
    await expect(picker(page).getByRole('option')).toHaveCount(1)
    await field.fill('')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(comparison(page).locator('[data-row="TITRE"]')).toContainText('Sur le seuil')
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      expect(await focusInside(page)).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(comparison(page)).toHaveCount(0)
    await expect(opener).toBeFocused()

    // « aller à » : le Script lit jusqu'à la réplique, sur une autre branche.
    await page.keyboard.press('Enter')
    await picker(page).getByRole('option', { name: /Sur le seuil/ }).click()
    await comparison(page).getByRole('button', { name: 'Aller à « Sur le seuil »' }).click()
    const target = page.getByRole('article', { name: 'Réplique Sur le seuil de Apprentie' })
    await expect(target).toBeInViewport({ timeout: E2E_MS.ui })
    // Le texte, d'où ↵ écrit.
    await expect(target.getByTestId('dialogue-line-read')).toBeFocused()
  })

  test('palette : « Comparer avec… — titre » ; sous 768 px la fenêtre se ferme', async ({ page }) => {
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(block(page, 'La masse levée')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.keyboard.press('Control+k')
    await page.getByTestId('scene-palette-input').fill('comparer')
    await page.getByRole('option', { name: /Comparer avec… — / }).click()
    await picker(page).getByRole('option').first().click()
    await expect(comparison(page)).toBeVisible()
    await page.setViewportSize({ width: 700, height: 900 })
    await expect(comparison(page)).toHaveCount(0)
    await expect(page.getByTestId('compare-with-button')).toHaveCount(0)
  })
})

test.describe('Comparer deux répliques : invité', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test('invité : la scène ouverte se lit, sans rien à comparer', async ({ page, request }, testInfo) => {
    const id = await seed(request, testInfo)
    try {
      const opened = await request.put(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/guest-visibility`, {
        data: { visible: true },
      })
      expect(opened.ok(), await opened.text()).toBe(true)
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
      await selectTwoCards(page)
      await expect(page.getByTestId('batch-compare')).toHaveCount(0)
      await page.keyboard.press('Alt+1')
      await expect(block(page, 'La masse levée')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Comparer avec…' })).toHaveCount(0)
    } finally {
      await remove(request, id)
    }
  })
})
