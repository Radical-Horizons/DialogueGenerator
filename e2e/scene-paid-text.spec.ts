/**
 * Aucun texte payé perdu (story 20.29), sur le **vrai serveur** et son client LLM factice : ni
 * route simulée, ni clé d'emplacement écrite à la main. `npm run test:e2e:paid-text`.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const GRAPH_API = '/api/v1/unity-dialogues/graph'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.PAID_TEXT_CAPTURES_DIR
const KEYS = ['e2e_a', 'e2e_b', 'e2e_c', 'e2e_d']

interface Choice { choiceId?: string; targetNode?: string }
interface Lot {
  job_id: string
  status: string
  slots: Array<{ key: string; choice_key: string }>
  results: Record<string, { status: string; applied?: boolean; response?: { node?: { id?: string } } }>
}

const sceneDoc = (keys: string[]) => ({
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Vous voilà enfin.',
      choices: keys.map((choiceId) => ({ choiceId, text: `Réponse ${choiceId.slice(-1).toUpperCase()}.` })),
    },
  ],
})

test.describe('Aucun texte payé perdu', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : npm run test:e2e:paid-text')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ actionTimeout: E2E_MS.control })

  let id = ''
  let otherId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    // Le serveur garde les lots d'un passage précédent : un identifiant par passage.
    id = `${uniqueE2EDocumentId('e2e-paid', testInfo)}-${Date.now().toString(36)}`
    otherId = `${id}-autre`
    await seedDocumentWithRetry(request, API_BASE, otherId, sceneDoc(['z']))
  })
  test.afterEach(async ({ request }) => {
    for (const documentId of [id, otherId]) {
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
    }
  })

  const seed = (request: APIRequestContext, keys: string[]) => seedDocumentWithRetry(request, API_BASE, id, sceneDoc(keys))

  async function savedChoices(request: APIRequestContext): Promise<Choice[]> {
    const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    const { document } = (await res.json()) as { document: { nodes: Array<{ id: string; choices?: Choice[] }> } }
    return document.nodes.find((node) => node.id === 'START')?.choices ?? []
  }
  const savedTarget = async (request: APIRequestContext, key: string) =>
    (await savedChoices(request)).find((choice) => choice.choiceId === key)?.targetNode ?? 'END'

  async function lotOf(request: APIRequestContext): Promise<Lot | null> {
    const res = await request.get(`${API_BASE}${GRAPH_API}/scene-lots?dialogue_id=${encodeURIComponent(id)}`)
    return ((await res.json()) as { job: Lot | null }).job
  }
  const okResults = (lot: Lot | null) => Object.values(lot?.results ?? {}).filter((result) => result.status === 'ok')

  /** Appels isolés partis du navigateur. */
  function countIsolatedCalls(page: Page): () => number {
    let count = 0
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith(`${GRAPH_API}/generate-node/jobs`)) count += 1
    })
    return () => count
  }

  const slotIn = (card: Locator) => card.getByTestId('card-write-slot')
  const startCard = (page: Page) => showCardAtFullZoom(page, 'START')
  const unplaced = (page: Page) => page.getByTestId('unplaced-text')

  async function openSlot(page: Page, rank: number): Promise<Locator> {
    const card = await startCard(page)
    // À 100 %, « À ÉCRIRE » n'est pas dessiné sur une réponse sans test : même demande que le menu de la carte.
    await page.evaluate((index) => {
      const e2e = window as unknown as {
        __graphViewStoreE2E: { getState: () => { requestWriteSlot: (nodeId: string, choiceIndex: number) => void } }
      }
      e2e.__graphViewStoreE2E.getState().requestWriteSlot('START', index)
    }, rank - 1)
    const slot = slotIn(card).last()
    await expect(slot).toBeVisible({ timeout: E2E_MS.control })
    return slot
  }
  async function generate(page: Page, rank: number): Promise<Locator> {
    const slot = await openSlot(page, rank)
    // Tant que l'app lit le lot de la scène, juste après l'ouverture, CTRL+↵ est refusé : on refrappe.
    await expect(async () => {
      if ((await slot.getAttribute('data-slot-status')) === 'rest') {
        await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      }
      await expect(slot).not.toHaveAttribute('data-slot-status', 'rest', { timeout: 1_000 })
    }).toPass({ timeout: E2E_MS.ui })
    await expect(slot).toHaveAttribute('data-slot-status', 'streaming', { timeout: E2E_MS.ui })
    return slot
  }
  async function removeChoice(page: Page, rank: number) {
    const card = await startCard(page)
    const row = card.getByTestId('text-card-choice').nth(rank - 1)
    await row.hover()
    await card.getByRole('button', { name: new RegExp(`Supprimer la réponse 0?${rank}$`) }).click()
  }
  async function openLotDrawer(page: Page): Promise<Locator> {
    await page.keyboard.press('Control+Shift+Enter')
    const drawer = page.getByTestId('scene-lot-drawer')
    await expect(drawer).toBeVisible({ timeout: E2E_MS.ui })
    return drawer
  }
  const lotDone = (page: Page) =>
    expect(page.getByTestId('scene-lot-status')).toHaveAttribute('data-phase', 'done', { timeout: E2E_MS.documentLoad })

  for (const via of ['autre scène', 'Accueil'] as const) {
    test(`génération finie scène quittée (${via}), page rechargée : le texte est rendu`, async ({ page, request }) => {
      await seed(request, ['e2e_a', 'e2e_b'])
      const calls = countIsolatedCalls(page)
      await gotoSceneGraphAndWaitForDocument(page, id)
      await generate(page, 2)
      // Navigation interne : la page n'est pas rechargée, le flux continue hors de la scène.
      const href = via === 'Accueil' ? '/scene' : `/scene?scene=${otherId}&vue=graphe`
      await page.evaluate((url) => {
        window.history.pushState({}, '', url)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, href)
      if (via === 'Accueil') await expect(page.getByTestId('scene-home-scroll')).toBeVisible({ timeout: E2E_MS.documentLoad })
      else await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.documentLoad })
      // Finie avant le rechargement : sinon la scène rouverte suit le job et pose le texte elle-même.
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('dialogueGenerator.writeSlotResults.v1')), { timeout: E2E_MS.documentLoad })
        .toContain('Texte de test')
      expect(await savedTarget(request, 'e2e_b')).toBe('END')
      await page.reload()
      await gotoSceneGraphAndWaitForDocument(page, id)
      const slot = slotIn(await startCard(page))
      await expect(slot).toHaveAttribute('data-slot-status', 'ready', { timeout: E2E_MS.ui })
      await expect(slot.getByTestId('write-slot-draft')).toContainText('Texte de test')
      await slot.getByTestId('write-slot-keep').click()
      await expect.poll(() => savedTarget(request, 'e2e_b'), { timeout: E2E_MS.documentLoad }).not.toBe('END')
      expect(calls()).toBe(1)
    })
  }

  test('retouche sans sortir du champ, page rechargée : la même option, son coût gardé', async ({ page, request }) => {
    await seed(request, ['e2e_a'])
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page, 1)
    await expect.poll(() => savedTarget(request, 'e2e_a'), { timeout: E2E_MS.documentLoad }).not.toBe('END')
    const created = await savedTarget(request, 'e2e_a')
    await page.keyboard.press('Alt+1')
    const block = () => page.getByTestId('script-view').getByRole('article').filter({ hasText: 'GÉNÉRÉ EN' })
    await block().getByText('Texte de test').click()
    await expect(block().getByRole('textbox', { name: /^Réplique de/ })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Ajout à la main.')
    // Le journal suit le document sans attendre la sortie du champ.
    const options = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/journal`)
      const { journal } = (await res.json()) as {
        journal: { entries: Record<string, { variants?: { options: Array<{ line: string; callId: string | null }> } }> }
      }
      return journal.entries[created]?.variants?.options ?? []
    }
    await expect.poll(async () => (await options())[0]?.line, { timeout: E2E_MS.documentLoad }).toContain('Ajout à la main.')
    const [{ callId }] = await options()

    await page.reload()
    await expect(block()).toContainText('Ajout à la main.', { timeout: E2E_MS.documentLoad })
    await expect(block().getByText('PROPOSITION')).toBeVisible()
    await expect(block().getByTestId('reply-options-nav')).toHaveCount(0)
    expect((await options()).map((option) => option.callId)).toEqual([callId])
  })

  test('réponse supprimée pendant la génération : lisible, copiable, encore là après rechargement', async ({ page, request }) => {
    await seed(request, ['e2e_a', 'e2e_b'])
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page, 2)
    await removeChoice(page, 2)
    await expect(unplaced(page)).toHaveCount(1, { timeout: E2E_MS.documentLoad })
    await expect(unplaced(page)).toContainText('Texte de test')
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/sans-place.png` })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await unplaced(page).getByTestId('unplaced-copy').click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Texte de test')
    await expect.poll(async () => (await savedChoices(request)).length, { timeout: E2E_MS.documentLoad }).toBe(1)

    await gotoSceneGraphAndWaitForDocument(page, id)
    await expect(unplaced(page)).toHaveCount(1)
    // Script et téléphone aussi.
    await page.keyboard.press('Alt+1')
    await expect(page.getByTestId('script-view')).toBeVisible()
    await expect(unplaced(page)).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    const dismiss = unplaced(page).getByTestId('unplaced-dismiss')
    // Déjà visible avant le changement de largeur : le rendu téléphone, lui, se fait attendre.
    await expect.poll(async () => (await dismiss.boundingBox())?.height, { timeout: E2E_MS.ui }).toBeGreaterThanOrEqual(44)
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/sans-place-telephone.png` })
    await dismiss.click()
    await expect(unplaced(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('script-view')).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(unplaced(page)).toHaveCount(0)
  })

  test('lot interrompu après une suite, première réponse supprimée, repris : chaque texte sous sa réponse', async ({ page, request }) => {
    await seed(request, ['e2e_a', 'e2e_b', 'e2e_c'])
    await gotoSceneGraphAndWaitForDocument(page, id)
    const drawer = await openLotDrawer(page)
    await expect(drawer.getByTestId('lot-generate')).toBeEnabled({ timeout: E2E_MS.ui })
    await drawer.getByTestId('lot-generate').click()
    await expect.poll(async () => okResults(await lotOf(request)).length, { timeout: E2E_MS.documentLoad, intervals: [200] }).toBe(1)
    await drawer.getByTestId('lot-interrupt').click()
    // L'appel déjà parti finit avant qu'on puisse reprendre.
    await expect(drawer.getByTestId('lot-resume')).toBeEnabled({ timeout: E2E_MS.documentLoad })
    const before = okResults(await lotOf(request)).length
    expect(before).toBeLessThan(3)
    await page.keyboard.press('Escape')
    await removeChoice(page, 1)
    await page.getByTestId('scene-lot-status').getByRole('button', { name: /reprendre/i }).click()
    await lotDone(page)

    const lot = (await lotOf(request)) as Lot
    expect(okResults(lot)).toHaveLength(3)
    for (const key of ['e2e_b', 'e2e_c']) {
      const slot = lot.slots.find((candidate) => candidate.choice_key === key)
      await expect
        .poll(() => savedTarget(request, key), { timeout: E2E_MS.documentLoad })
        .toBe(lot.results[slot?.key ?? '']?.response?.node?.id)
    }
  })

  test('suite en génération exclue du lot ; appels facturés = posés + sans place + rejetés', async ({ page, request }) => {
    await seed(request, KEYS)
    const isolated = countIsolatedCalls(page)
    await gotoSceneGraphAndWaitForDocument(page, id)
    await generate(page, 1)
    const drawer = await openLotDrawer(page)
    await expect(drawer.getByTestId('lot-estimate-excluded')).toContainText('1', { timeout: E2E_MS.ui })
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/lot-exclue.png` })
    await drawer.getByTestId('lot-generate').click()
    await expect.poll(async () => (await lotOf(request))?.slots.map((slot) => slot.choice_key), { timeout: E2E_MS.ui }).toEqual(KEYS.slice(1))
    await page.keyboard.press('Escape')
    // Réponse supprimée pendant le lot : son texte est payé, sans place.
    await removeChoice(page, 4)
    await lotDone(page)
    await expect(unplaced(page)).toHaveCount(1, { timeout: E2E_MS.ui })
    await expect.poll(async () => (await savedChoices(request)).filter((c) => (c.targetNode ?? 'END') !== 'END').length, { timeout: E2E_MS.documentLoad }).toBe(3)

    const rejected = await savedTarget(request, 'e2e_c')
    const card = await showCardAtFullZoom(page, rejected)
    await card.getByRole('button', { name: 'Rejeter' }).click()
    await expect(page.locator(`.react-flow__node[data-id="${rejected}"]`)).toHaveCount(0, { timeout: E2E_MS.ui })
    await expect.poll(() => savedTarget(request, 'e2e_c'), { timeout: E2E_MS.documentLoad }).toBe('END')

    const billed = isolated() + okResults(await lotOf(request)).length
    const placed = (await savedChoices(request)).filter((c) => (c.targetNode ?? 'END') !== 'END').length
    expect(isolated()).toBe(1)
    expect(billed).toBe(4)
    expect(billed).toBe(placed + (await unplaced(page).count()) + 1)

    // Un seul CTRL+Z rend la réplique rejetée, reliée ; le lien tient au rechargement.
    await page.keyboard.press('Control+z')
    await expect.poll(() => savedTarget(request, 'e2e_c'), { timeout: E2E_MS.documentLoad }).toBe(rejected)
    await gotoSceneGraphAndWaitForDocument(page, id)
    expect(await savedTarget(request, 'e2e_c')).toBe(rejected)
  })
})
