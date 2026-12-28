/**
 * Versions de la scène (story 10.5), sur le **vrai serveur** et son client LLM factice : suppression
 * retrouvée après rechargement, nom, restauration et annulation, renommage, lot, restauration pendant
 * un lot. `node scripts/e2e-dummy-llm.cjs e2e/scene-history.spec.ts`.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'
import { toastText } from './helpers/toast'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.HISTORY_CAPTURES_DIR

interface Reply { id: string; line?: string; choices?: Array<{ choiceId?: string; targetNode?: string }> }
interface Version { id: string; origin: string; name: string | null; replyCount: number }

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
        { choiceId: 'e2e_a', text: 'Je paie.', targetNode: 'N1', traitRequirements: [{ trait: 'Empatique', minValue: 3 }] },
        { choiceId: 'e2e_b', text: 'Plus tard.', targetNode: 'END' },
        { choiceId: 'e2e_c', text: 'Quelle dette ?', targetNode: 'END' },
      ],
    },
    { id: 'N1', title: 'Le prix', speaker: 'Grish', line: '*Il tend la main.* Cent pièces.', choices: [] },
  ],
})

test.describe('Versions de la scène', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let id = ''

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-history', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, sceneDoc())
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  const url = (suffix = '') => `${API_BASE}/api/v1/documents/${encodeURIComponent(id)}${suffix}`
  async function replies(request: APIRequestContext): Promise<Reply[]> {
    const res = await request.get(url())
    return ((await res.json()) as { document: { nodes: Reply[] } }).document.nodes
  }
  const ids = async (request: APIRequestContext) => (await replies(request)).map((reply) => reply.id)
  const targetOf = async (request: APIRequestContext, key: string) =>
    (await replies(request))
      .find((reply) => reply.id === 'START')
      ?.choices?.find((choice) => choice.choiceId === key)?.targetNode ?? 'END'
  async function versions(request: APIRequestContext): Promise<Version[]> {
    const res = await request.get(url('/versions'))
    return ((await res.json()) as { versions: Version[] }).versions
  }
  const count = async (request: APIRequestContext, origin: string) =>
    (await versions(request)).filter((version) => version.origin === origin).length

  async function openHistory(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: /fiche de scène/i }).last().click()
    await page.getByRole('menuitem', { name: 'Versions de la scène' }).click()
    const drawer = page.getByTestId('scene-history-drawer')
    await expect(drawer).toBeVisible({ timeout: E2E_MS.ui })
    return drawer
  }
  const row = (drawer: Locator, text: string) => drawer.getByTestId('scene-history-row').filter({ hasText: text })
  const capture = async (drawer: Locator, name: string) => {
    if (CAPTURES_DIR) await drawer.screenshot({ path: `${CAPTURES_DIR}/${name}.png` })
  }
  async function removeReply(page: Page, request: APIRequestContext, nodeId: string) {
    const card = await showCardAtFullZoom(page, nodeId)
    // Bord gauche de l'en-tête : sélectionne la carte sans ouvrir un champ.
    await card.click({ position: { x: 4, y: 4 } })
    await page.keyboard.press('Delete')
    await expect(page.locator(`.react-flow__node[data-id="${nodeId}"]`)).toHaveCount(0)
    await expect.poll(() => ids(request), { timeout: E2E_MS.documentLoad }).not.toContain(nodeId)
  }

  test('réplique supprimée puis page rechargée : retrouvée, nommée, restaurée ; annuler la retire', async ({ page, request }) => {
    await gotoSceneGraphAndWaitForDocument(page, id)
    await removeReply(page, request, 'N1')
    await gotoSceneGraphAndWaitForDocument(page, id)
    await expect(page.locator('.react-flow__node[data-id="N1"]')).toHaveCount(0)

    let drawer = await openHistory(page)
    await expect(row(drawer, 'Avant une suppression')).toHaveCount(1)
    await expect(row(drawer, 'Avant une suppression')).toContainText('2 RÉPLIQUES')
    await expect(drawer.getByRole('region', { name: 'RETIRÉE · 1' })).toContainText('Le prix')
    const modified = drawer.getByRole('region', { name: 'MODIFIÉE · 1' }).getByTestId('scene-history-change')
    await expect(modified).toContainText('LIENS')
    await modified.click()
    await expect(drawer.getByTestId('scene-history-detail')).toContainText('Le prix')
    await capture(drawer, 'suppression')

    await drawer.getByTestId('scene-history-name').click()
    await drawer.getByLabel('Nom de la version').fill('Avec le prix')
    await capture(drawer, 'nommer')
    await page.keyboard.press('Enter')
    await expect(row(drawer, 'Avec le prix')).toContainText('AVANT UNE SUPPRESSION')
    await expect(drawer.getByTestId('scene-history-subline')).toContainText('1 NOMMÉE')

    await drawer.getByTestId('scene-history-restore').click()
    await expect(drawer).toHaveCount(0)
    await expect(page.locator('.react-flow__node[data-id="N1"]')).toHaveCount(1)
    await expect(toastText(page, /^Version de \d\d:\d\d restaurée$/)).toBeVisible()
    await expect.poll(() => targetOf(request, 'e2e_a'), { timeout: E2E_MS.documentLoad }).toBe('N1')
    await expect.poll(() => count(request, 'restore'), { timeout: E2E_MS.documentLoad }).toBe(1)

    await page.getByRole('button', { name: /Annuler/ }).last().click()
    await expect.poll(() => ids(request), { timeout: E2E_MS.documentLoad }).toEqual(['START'])
    expect(await targetOf(request, 'e2e_a')).toBe('END')
    drawer = await openHistory(page)
    await expect(row(drawer, 'Avec le prix')).toHaveCount(1)
  })

  test('renommer une mécanique : la scène d’avant est gardée « Avant un renommage »', async ({ page, request }) => {
    await gotoSceneGraphAndWaitForDocument(page, id)
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: 'Renommer une mécanique…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Renommer une mécanique' })
    await dialog.getByTestId('rename-mechanic-from').fill('Empatique')
    await dialog.getByTestId('rename-mechanic-to').fill('Empathique')
    await expect(dialog.getByTestId('rename-mechanic-count')).toContainText('1 OCCURRENCE', { timeout: E2E_MS.ui })
    await dialog.getByRole('button', { name: /Appliquer|Renommer/ }).last().click()
    await expect(dialog.getByTestId('rename-mechanic-summary')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => count(request, 'rename'), { timeout: E2E_MS.documentLoad }).toBe(1)
    const drawer = await openHistory(page)
    await expect(row(drawer, 'Avant un renommage')).toHaveCount(1)
    await expect(drawer.getByTestId('scene-history-change')).toContainText('MÉCANIQUES')
  })

  test('lot : une seule version d’avant ; restaurée pendant le lot, les textes suivants se posent et rien ne se perd', async ({ page, request }) => {
    await gotoSceneGraphAndWaitForDocument(page, id)
    await page.keyboard.press('Control+Shift+Enter')
    const lot = page.getByTestId('scene-lot-drawer')
    await expect(lot.getByTestId('lot-generate')).toBeEnabled({ timeout: E2E_MS.ui })
    await lot.getByTestId('lot-generate').click()
    await expect.poll(() => count(request, 'lot'), { timeout: E2E_MS.documentLoad, intervals: [200] }).toBe(1)
    await page.keyboard.press('Escape')

    const drawer = await openHistory(page)
    await row(drawer, 'Avant un lot').click()
    await expect(row(drawer, 'Avant un lot')).toContainText('2 RÉPLIQUES')
    await expect(drawer.getByTestId('scene-history-summary')).toContainText(/AJOUTÉE/)
    await drawer.getByTestId('scene-history-restore').click()
    await expect(drawer).toHaveCount(0)

    await expect(page.getByTestId('scene-lot-status')).toHaveAttribute('data-phase', 'done', { timeout: E2E_MS.documentLoad })
    const res = await request.get(`${API_BASE}/api/v1/unity-dialogues/graph/scene-lots?dialogue_id=${encodeURIComponent(id)}`)
    const { job } = (await res.json()) as { job: { slots: unknown[]; results: Record<string, { status: string }> } }
    const paid = Object.values(job.results).filter((result) => result.status === 'ok').length
    expect(paid).toBe(job.slots.length)
    // Une version « Avant un lot » pour tout le lot, une « Avant une restauration ».
    await expect.poll(() => count(request, 'restore'), { timeout: E2E_MS.documentLoad }).toBe(1)
    expect(await count(request, 'lot')).toBe(1)

    // Chaque texte payé : dans la scène, dans l'état gardé d'avant la restauration, ou sans place.
    const replaced = (await versions(request)).find((version) => version.origin === 'restore') as Version
    const kept = (await (await request.get(url(`/versions/${replaced.id}`))).json()) as { document: { nodes: Reply[] } }
    await expect
      .poll(
        async () => {
          const texts = new Set([...(await ids(request)), ...kept.document.nodes.map((reply) => reply.id)])
          return texts.size - 2 + (await page.getByTestId('unplaced-text').count())
        },
        { timeout: E2E_MS.documentLoad },
      )
      .toBe(paid)
  })

  test('scène neuve : aucune version ; Actions ▾ y mène aussi', async ({ page }) => {
    await gotoSceneGraphAndWaitForDocument(page, id)
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByTestId('btn-scene-versions').click()
    const drawer = page.getByTestId('scene-history-drawer')
    await expect(drawer.getByTestId('scene-history-empty')).toContainText('Aucune version précédente')
    await capture(drawer, 'vide')
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    // L'entrée du menu a disparu : le focus va à la carte sélectionnée, pas au corps de la page.
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeFocused()
  })
})
