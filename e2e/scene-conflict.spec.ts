/**
 * Deux pages ouvertes sur la même scène, sur le **vrai serveur** : aucune des deux n'écrase l'autre.
 * Ce qui n'a pas été écrit des deux côtés est réuni, le reste se retrouve dans les versions.
 * `node scripts/e2e-dummy-llm.cjs e2e/scene-conflict.spec.ts`.
 */
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.CONFLICT_CAPTURES_DIR

interface Reply { id: string; line?: string }

const sceneDoc = () => ({
  schemaVersion: '1.1.0',
  title: 'La dette',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Tu reviens pour la dette ?',
      choices: [
        { choiceId: 'e2e_a', text: 'Je paie.', targetNode: 'N1' },
        { choiceId: 'e2e_b', text: 'Plus tard.', targetNode: 'END' },
      ],
    },
    { id: 'N1', title: 'Le prix', speaker: 'Grish', line: 'Cent pièces.', choices: [] },
  ],
})

test.describe('Deux pages sur la même scène', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-conflict', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc())
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  const url = (suffix = '') => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}${suffix}`
  async function lines(request: APIRequestContext) {
    const res = await request.get(url())
    const { nodes } = ((await res.json()) as { document: { nodes: Reply[] } }).document
    return Object.fromEntries(nodes.map((reply) => [reply.id, reply.line]))
  }

  /** Deux appareils : chacun son stockage, son journal local et sa connexion. */
  async function twoPages(browser: Browser): Promise<[Page, Page]> {
    const open = async () => {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
      await gotoSceneGraphAndWaitForDocument(page, id)
      return page
    }
    return [await open(), await open()]
  }

  async function write(page: Page, nodeId: string, text: string) {
    const card = await showCardAtFullZoom(page, nodeId)
    await card.getByTestId('dialogue-line-read').click()
    const field = card.getByRole('textbox', { name: 'Réplique de Grish' })
    await expect(field).toBeFocused()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type(text)
    await expect(field).toHaveValue(text)
  }
  const announce = (page: Page) => page.getByTestId('scene-toast-region').getByTestId('scene-toast')
  /** Le canvas ne rend que les cartes à l'écran : celle qu'on lit s'y place d'abord. */
  async function expectShown(page: Page, nodeId: string, text: string) {
    const card = await showCardAtFullZoom(page, nodeId)
    await expect(card.getByTestId('dialogue-line-read')).toHaveText(text)
  }
  const capture = async (page: Page, name: string) => {
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
  }
  async function openHistory(page: Page) {
    await page.getByRole('button', { name: /fiche de scène/i }).last().click()
    await page.getByRole('menuitem', { name: 'Versions de la scène' }).click()
    const drawer = page.getByTestId('scene-history-drawer')
    await expect(drawer).toBeVisible({ timeout: E2E_MS.ui })
    return drawer
  }

  test('chacun sa réplique : les deux textes restent, annuler ne retire que le sien', async ({ browser, request }) => {
    const [first, second] = await twoPages(browser)
    await write(first, 'START', 'La dette, enfin.')
    await first.keyboard.press('Escape')
    await expect.poll(() => lines(request), { timeout: E2E_MS.documentLoad }).toMatchObject({ START: 'La dette, enfin.' })

    await write(second, 'N1', 'Deux cents pièces.')
    await expect
      .poll(() => lines(request), { timeout: E2E_MS.documentLoad })
      .toEqual({ START: 'La dette, enfin.', N1: 'Deux cents pièces.' })
    await expect(announce(second)).toContainText('LES DEUX VERSIONS SONT RÉUNIES')
    // Le champ ouvert a traversé la fusion : la frappe continue là où elle était.
    await second.keyboard.type(' Pas une de moins.')
    await second.keyboard.press('Escape')
    await expectShown(second, 'START', 'La dette, enfin.')
    await expect
      .poll(() => lines(request), { timeout: E2E_MS.documentLoad })
      .toEqual({ START: 'La dette, enfin.', N1: 'Deux cents pièces. Pas une de moins.' })
    await capture(second, 'fusion')

    // L'autre page, qui n'a rien vu passer, écrit à son tour : elle reçoit la suite sans la reprendre.
    await write(first, 'START', 'Encore toi !')
    await expect
      .poll(() => lines(request), { timeout: E2E_MS.documentLoad })
      .toEqual({ START: 'Encore toi !', N1: 'Deux cents pièces. Pas une de moins.' })
    await first.keyboard.press('Escape')
    await expectShown(first, 'N1', 'Deux cents pièces. Pas une de moins.')
    await first.getByRole('button', { name: /Annuler/ }).last().click()
    await expect
      .poll(() => lines(request), { timeout: E2E_MS.documentLoad })
      .toEqual({ START: 'La dette, enfin.', N1: 'Deux cents pièces. Pas une de moins.' })
    await expectShown(first, 'START', 'La dette, enfin.')
  })

  test('la même réplique : la saisie reste, l’autre texte est dans Versions, sans attendre dix minutes', async ({ browser, request }) => {
    const [first, second] = await twoPages(browser)
    await write(first, 'START', 'Écrit sur le premier poste.')
    await expect.poll(async () => (await lines(request)).START, { timeout: E2E_MS.documentLoad }).toBe('Écrit sur le premier poste.')

    await write(second, 'START', 'Écrit sur le second.')
    await expect(announce(second)).toContainText('ÉCRIT DES DEUX CÔTÉS : 1 RÉPLIQUE', { timeout: E2E_MS.documentLoad })
    await expect(announce(second)).toContainText('L’AUTRE EST DANS VERSIONS')
    await capture(second, 'collision')
    await second.keyboard.press('Escape')
    await expect.poll(async () => (await lines(request)).START, { timeout: E2E_MS.documentLoad }).toBe('Écrit sur le second.')

    const drawer = await openHistory(second)
    const row = drawer.getByTestId('scene-history-row').filter({ hasText: 'Avant un conflit' })
    await expect(row).toHaveCount(1)
    await row.click()
    await drawer.getByRole('region', { name: 'MODIFIÉE · 1' }).getByTestId('scene-history-change').click()
    await expect(drawer.getByTestId('scene-history-detail')).toContainText('premier poste')
    await capture(second, 'versions')
  })

  test('réplique supprimée ici, réécrite là-bas : elle revient', async ({ browser, request }) => {
    const [first, second] = await twoPages(browser)
    await write(first, 'N1', 'Mille pièces.')
    await expect.poll(async () => (await lines(request)).N1, { timeout: E2E_MS.documentLoad }).toBe('Mille pièces.')

    const card = await showCardAtFullZoom(second, 'N1')
    // Bord gauche de l'en-tête : sélectionne la carte sans ouvrir un champ.
    await card.click({ position: { x: 4, y: 4 } })
    await second.keyboard.press('Delete')
    await expect(announce(second).filter({ hasText: 'SUPPRESSION IGNORÉE' })).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expectShown(second, 'N1', 'Mille pièces.')
    expect((await lines(request)).N1).toBe('Mille pièces.')
  })
})
