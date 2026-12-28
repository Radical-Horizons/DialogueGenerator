/**
 * Relier et délier dans la scène : une réponse, une issue de test ou la suite d'une réplique se relie
 * à une réplique déjà écrite, cherchée par son nom ; un lien se retire au même endroit, ou au clavier
 * sur le fil sélectionné du graphe. Toujours vérifié sur le document enregistré. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { dragPortTo, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'
import { toastText } from './helpers/toast'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-links'

const seedDocument = (id: string) => ({
  schemaVersion: '1.2.0',
  title: `Liens e2e ${id}`,
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron',
      line: 'Bienvenue à la forge.',
      choices: [
        { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-a' },
        { choiceId: 'c-2', text: 'Parlez-moi du marteau.' },
        { choiceId: 'c-3', text: 'Forcer le coffre.', test: 'Force+Athlétisme:12' },
      ],
    },
    { id: 'node-a', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.' },
    { id: 'node-b', title: 'Le marteau', speaker: 'Brugo', line: 'Il pèse son poids.' },
  ],
})

type DocNode = { id: string; nextNode?: string; choices?: Array<Record<string, unknown>> }

async function serverNode(request: APIRequestContext, id: string, nodeId: string): Promise<DocNode | undefined> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  const { document } = (await res.json()) as { document?: { nodes?: DocNode[] } }
  return document?.nodes?.find((node) => node.id === nodeId)
}

/** Cible d'une réponse au serveur ; une réponse sans suite y vaut `END`, ou rien si jamais reliée. */
const savedTarget = async (request: APIRequestContext, id: string, index: number, field = 'targetNode') =>
  (await serverNode(request, id, 'START'))?.choices?.[index]?.[field] ?? 'END'

const card = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
const linkSearch = (page: Page) => page.getByTestId('link-target-picker').getByRole('combobox')
/** Le bouton ↶ de la barre porte aussi le nom « Annuler CTRL+Z » : viser le libellé du toast. */
const undoFromToast = (page: Page) => page.getByRole('button').filter({ hasText: /^AnnulerCTRL\+Z$/ })

async function openScene(page: Page, request: APIRequestContext, id: string, view: 'script' | 'graphe'): Promise<void> {
  await seedDocumentWithRetry(request, API_BASE, id, seedDocument(id))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=${view}`)
}

/** Descend au bouton par TAB depuis l'élément focalisé. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 12; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
}

/** Clique le fil en un point de son tracé que rien ne recouvre. */
async function clickWire(page: Page, targetId: string): Promise<void> {
  const point = await page.evaluate((target) => {
    const edges = [...document.querySelectorAll<SVGGElement>('.react-flow__edge')]
    const edge = edges.find((group) => group.getAttribute('aria-label')?.endsWith(` vers ${target}`))
    const path = edge?.querySelector<SVGPathElement>('path.react-flow__edge-path')
    if (!edge || !path) return null
    const length = path.getTotalLength()
    const matrix = path.getScreenCTM()!
    for (let ratio = 0.3; ratio < 0.8; ratio += 0.05) {
      const at = path.getPointAtLength(length * ratio).matrixTransform(matrix)
      if (edge.contains(document.elementFromPoint(at.x, at.y))) return { x: at.x, y: at.y }
    }
    return null
  }, targetId)
  expect(point, `fil vers ${targetId} atteignable à la souris`).not.toBeNull()
  await page.mouse.click(point!.x, point!.y)
}

test.describe('Relier et délier dans la scène', () => {
  test.slow()

  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('Script, au clavier : relier une réponse par le nom, délier, annuler ; une issue de test aussi', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openScene(page, request, id, 'script')
    const add = page.locator('[data-block="START"]').getByRole('button', { name: 'Ajouter une mécanique' })
    await expect(add.nth(1)).toBeVisible({ timeout: E2E_MS.graphLoad })

    await add.nth(1).focus()
    await page.keyboard.press('Enter')
    const link = page.getByRole('button', { name: 'Relier à… : la réponse 02' })
    await expect(link).toBeVisible()
    await tabTo(page, link)
    await page.keyboard.press('Enter')
    await expect(linkSearch(page)).toBeFocused()
    await page.keyboard.type('marteau')
    await page.keyboard.press('Enter')
    await expect(link).toBeFocused()
    await expect(page.getByTestId('response-link-summary')).toHaveText('→ Le marteau')
    await expect.poll(() => savedTarget(request, id, 1), { timeout: E2E_MS.graphLoad }).toBe('node-b')

    const unlink = page.getByRole('button', { name: 'Délier la réponse 02' })
    const unlinkByKeyboard = async () => {
      await page.keyboard.press('Shift+Tab')
      await expect(unlink).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(link).toBeFocused()
      await expect(page.getByTestId('response-link-summary')).toHaveText('à écrire')
    }
    await unlinkByKeyboard()
    await expect.poll(() => savedTarget(request, id, 1), { timeout: E2E_MS.graphLoad }).toBe('END')
    // La réplique visée reste au document, détachée.
    expect(await serverNode(request, id, 'node-b')).toMatchObject({ id: 'node-b' })
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('response-link-summary')).toHaveText('→ Le marteau')
    await expect.poll(() => savedTarget(request, id, 1), { timeout: E2E_MS.graphLoad }).toBe('node-b')

    // « Annuler » du toast (6 s) rend aussi le lien ; cliquer hors du popover le ferme.
    await unlinkByKeyboard()
    await undoFromToast(page).click()
    await add.nth(1).click()
    await expect(page.getByTestId('response-link-summary')).toHaveText('→ Le marteau')
    await expect.poll(() => savedTarget(request, id, 1), { timeout: E2E_MS.graphLoad }).toBe('node-b')

    // Réponse testée : une rangée par issue, la même recherche.
    await page.keyboard.press('Escape')
    await add.nth(2).focus()
    await page.keyboard.press('Enter')
    const outcome = page.getByRole('button', { name: 'Relier à… : l’issue « Échec » de la réponse 03' })
    await expect(outcome).toBeVisible()
    await tabTo(page, outcome)
    await page.keyboard.press('Enter')
    await page.keyboard.type('chante')
    await page.keyboard.press('Enter')
    await expect
      .poll(() => savedTarget(request, id, 2, 'testFailureNode'), { timeout: E2E_MS.graphLoad })
      .toBe('node-a')

    // Rechargé : les liens sont bien ceux du document.
    await page.reload()
    await expect(add.nth(2)).toBeVisible({ timeout: E2E_MS.graphLoad })
    await add.nth(2).click()
    await expect(page.getByTestId('response-link-summary').filter({ hasText: '→ La lame' })).toHaveCount(1)
  })

  test('Graphe : Suppr délie le fil cliqué, le toast le rend ; supprimer une carte ne pose aucune question', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openScene(page, request, id, 'graphe')
    await expect(card(page, 'START').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.waitForTimeout(E2E_MS.viewSettle)

    const wires = page.locator('.react-flow__edge')
    await clickWire(page, 'node-a')
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('scene-toast').getByText('Réponse déliée')).toBeVisible()
    await expect(wires).toHaveCount(0)
    await undoFromToast(page).click()
    await expect(wires).toHaveCount(1)

    await clickWire(page, 'node-a')
    await page.keyboard.press('Backspace')
    await expect(wires).toHaveCount(0)
    await expect.poll(() => savedTarget(request, id, 0), { timeout: E2E_MS.graphLoad }).toBe('END')
    await page.keyboard.press('Control+z')
    await expect(wires).toHaveCount(1)
    await expect.poll(() => savedTarget(request, id, 0), { timeout: E2E_MS.graphLoad }).toBe('node-a')

    // La carte part avec son lien, sans fenêtre.
    await card(page, 'node-a').focus()
    await page.keyboard.press('Enter')
    // ÉCHAP avant que le champ ait le focus désélectionnerait la carte.
    await expect(card(page, 'node-a').getByRole('textbox', { name: /^Réplique de / })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(card(page, 'node-a')).toBeFocused()
    await page.keyboard.press('Delete')
    await expect(card(page, 'node-a')).toHaveCount(0)
    await expect(toastText(page, 'Réplique supprimée')).toBeVisible()
    await undoFromToast(page).click()
    await expect(card(page, 'node-a')).toBeVisible()
  })

  test('Graphe : « SUITE → » d’une carte sans réponse relie la suite par son nom, puis la délie', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openScene(page, request, id, 'graphe')
    await expect(card(page, 'node-a').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await page.waitForTimeout(E2E_MS.viewSettle)
    await card(page, 'node-a').focus()
    await page.keyboard.press('Enter')

    await card(page, 'node-a').getByTestId('next-link').click()
    await expect(linkSearch(page)).toBeFocused()
    // TAB referme la recherche sans quitter le popover, puis y boucle.
    const link = page.getByRole('button', { name: 'Relier à… : la suite' })
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Fermer la suite de la réplique, ÉCHAP' })).toBeFocused()
    await link.click()
    await expect(linkSearch(page)).toBeFocused()
    await page.keyboard.type('brugo')
    await page.getByRole('option', { name: /Le marteau/ }).click()
    await expect.poll(async () => (await serverNode(request, id, 'node-a'))?.nextNode, { timeout: E2E_MS.graphLoad }).toBe('node-b')

    await page.getByRole('button', { name: 'Délier la suite' }).click()
    await expect(page.getByTestId('scene-toast').getByText('Suite déliée')).toBeVisible()
    await expect
      .poll(async () => (await serverNode(request, id, 'node-a'))?.nextNode ?? null, { timeout: E2E_MS.graphLoad })
      .toBeNull()
  })

  test('Graphe : lien lâché dans le vide, « Relier à… », la réplique se choisit à la souris', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openScene(page, request, id, 'graphe')
    await expect(card(page, 'START').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    const source = await showCardAtFullZoom(page, 'START')
    const empty = await page.evaluate(() => {
      const pane = document.querySelector('.react-flow__pane')!
      const { left, top, right, bottom } = pane.getBoundingClientRect()
      for (let y = top + 60; y < bottom - 60; y += 40) {
        for (let x = right - 60; x > left + 60; x -= 40) {
          const around = [[x, y], [x - 40, y], [x + 40, y], [x, y - 40], [x, y + 40]]
          if (around.every(([px, py]) => document.elementFromPoint(px, py) === pane)) return { x, y }
        }
      }
      return null
    })
    expect(empty, 'un endroit vide du canvas').not.toBeNull()
    await dragPortTo(page, source.locator('[data-handleid="choice:c-2"]'), empty!)
    await page.getByRole('button', { name: 'Relier à…', exact: true }).click()
    await expect(linkSearch(page)).toBeFocused()
    await page.getByRole('option', { name: /Le marteau/ }).click()
    await expect(page.getByRole('dialog', { name: 'Lien relâché dans le vide' })).toHaveCount(0)
    await expect.poll(() => savedTarget(request, id, 1), { timeout: E2E_MS.graphLoad }).toBe('node-b')
  })
})

test.describe('Au doigt : un toucher fait juste après avoir écrit', () => {
  test.slow()
  test.use({ hasTouch: true })

  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('Script : « + Réponse », touché avec le champ de la réplique encore ouvert, agit du premier coup', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openScene(page, request, id, 'script')
    await page.setViewportSize({ width: 768, height: 1024 })
    const block = page.locator('[data-block="START"]')
    await expect(block).toBeVisible({ timeout: E2E_MS.graphLoad })
    await block.getByTestId('dialogue-line-read').tap()
    await expect(block.getByRole('textbox')).toBeFocused()
    await page.keyboard.type(' Entrez.')
    const add = block.getByRole('button', { name: '+ Réponse' })
    await add.tap()
    // Le champ de la réplique s'est replié, celui de la nouvelle réponse a pris la suite.
    await expect(block.getByRole('textbox', { name: /éponse/ })).toBeFocused()
    await expect
      .poll(async () => (await serverNode(request, id, 'START'))?.choices?.length, { timeout: E2E_MS.graphLoad })
      .toBe(4)
  })
})
