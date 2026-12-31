/**
 * Story 18.9, lot A : au clavier, une carte de la scène est un widget composite. ENTRÉE y entre
 * (vue à 100 % sous 75 %), TAB suit la chaîne de ses champs et boutons, ÉCHAP rend le focus à la
 * carte puis la désélectionne ; une carte créée en tirant un port s'ouvre curseur dans la réplique.
 * L'anneau de focus ne paraît qu'au clavier. Lot B : entre cartes, TAB suit l'ordre du flux, amène
 * une carte hors champ dans la vue, saute liens et gouttière, sort du canvas et y revient sur la
 * dernière carte focalisée. Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-keyboard'

const seedDocument = (id: string) => ({
  schemaVersion: '1.2.0',
  title: `Clavier e2e ${id}`,
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron',
      line: 'Bienvenue à la forge.',
      choices: [
        { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-a' },
        { choiceId: 'c-2', text: 'Parlez-moi du marteau.', targetNode: 'node-b' },
      ],
    },
    { id: 'node-a', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
    { id: 'node-b', title: 'Le marteau', speaker: 'Forgeron', line: 'Il pèse son poids.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
  ],
})

/** Trois rangs : START → a, b ; a → c ; b → d ; d renvoie à c, de son rang (lien lointain en gouttière). */
const flowDocument = (id: string) => ({
  schemaVersion: '1.2.0',
  title: `Flux e2e ${id}`,
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron',
      line: 'Bienvenue à la forge.',
      choices: [
        { choiceId: 'c-1', text: 'La lame.', targetNode: 'node-a' },
        { choiceId: 'c-2', text: 'Le marteau.', targetNode: 'node-b' },
      ],
    },
    { id: 'node-a', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante.', choices: [{ choiceId: 'c-3', text: 'Et ensuite ?', targetNode: 'node-c' }] },
    { id: 'node-b', title: 'Le marteau', speaker: 'Forgeron', line: 'Il pèse.', choices: [{ choiceId: 'c-4', text: 'Et ensuite ?', targetNode: 'node-d' }] },
    { id: 'node-c', title: 'La garde', speaker: 'Forgeron', line: 'Ferme.', choices: [{ choiceId: 'c-5', text: 'Merci.' }] },
    { id: 'node-d', title: 'Le manche', speaker: 'Forgeron', line: 'Usé.', choices: [{ choiceId: 'c-6', text: 'Et la garde ?', targetNode: 'node-c' }] },
  ],
})

type DocNode = { id: string; speaker?: string; title?: string; line?: string; choices?: Array<{ text?: string; targetNode?: string }> }

async function serverNodes(request: APIRequestContext, id: string): Promise<DocNode[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  return ((await res.json()) as { document?: { nodes?: DocNode[] } }).document?.nodes ?? []
}

const card = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)

/** Vue posée sur une carte à un zoom donné (sans animation). */
async function viewCardAt(page: Page, nodeId: string, zoom: number): Promise<void> {
  await page.evaluate(
    ({ id, z }) => {
      const view = (window as unknown as {
        __graphViewStoreE2E?: {
          getState: () => { reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null }
        }
      }).__graphViewStoreE2E
      view?.getState().reactFlowInstance?.fitView({ nodes: [{ id }], minZoom: z, maxZoom: z, duration: 0 })
    },
    { id: nodeId, z: zoom },
  )
}

async function currentZoom(page: Page): Promise<number> {
  return page.evaluate(() => {
    const view = (window as unknown as {
      __graphViewStoreE2E?: { getState: () => { reactFlowInstance: { getZoom: () => number } | null } }
    }).__graphViewStoreE2E
    return view?.getState().reactFlowInstance?.getZoom() ?? 0
  })
}

async function selectedIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __graphStoreE2E?: { getState: () => { selectedNodeIds: string[] } } })
      .__graphStoreE2E
    return api?.getState().selectedNodeIds ?? []
  })
}

const focusedNodeId = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest('.react-flow__node')?.getAttribute('data-id') ?? null)

const focusedIsWrapper = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.classList.contains('react-flow__node') ?? false)

const outlineOf = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as HTMLElement)
    return `${style.outlineStyle} ${style.outlineWidth}`
  })

async function openSceneGraph(page: Page, request: APIRequestContext, id: string): Promise<void> {
  await seedDocumentWithRetry(request, API_BASE, id, seedDocument(id))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
  await expect(card(page, 'START').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
}

test.describe('Graphe de la scène — clavier (story 18.9)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('sans souris : ENTRÉE à 50 %, locuteur, titre, réplique et deux réponses, ÉCHAP ; rechargé à l’identique', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await viewCardAt(page, 'node-a', 0.5)
    await expect(card(page, 'node-a').locator('[data-card="text"]')).toHaveAttribute('data-tier', 'read', {
      timeout: E2E_MS.ui,
    })

    // Fin du chargement : la première réplique est sélectionnée (`useDialogueLoader`).
    await expect.poll(() => selectedIds(page)).toEqual(['START'])
    // Recevoir le focus ne change rien (WCAG 3.2.1).
    await card(page, 'node-a').focus()
    expect(await selectedIds(page)).toEqual(['START'])

    // ENTRÉE : vue à 100 %, carte seule sélectionnée, curseur en fin de réplique.
    await page.keyboard.press('Enter')
    const line = card(page, 'node-a').getByRole('textbox', { name: /^Réplique de / })
    await expect(line).toBeFocused()
    await expect.poll(() => currentZoom(page)).toBe(1)
    expect(await selectedIds(page)).toEqual(['node-a'])
    expect(await line.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe('Elle chante encore.'.length)
    await expect(line).toHaveAttribute('data-focus-ring', '')
    await page.keyboard.type(' *Il sourit.*')

    // MAJ+TAB : titre, puis locuteur ; chaque champ s'ouvre curseur en fin.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    const speaker = card(page, 'node-a').getByRole('combobox', { name: 'Locuteur' })
    await expect(speaker).toBeFocused()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('Brugo')
    await page.keyboard.press('Tab')
    const title = card(page, 'node-a').getByRole('textbox', { name: 'Titre' })
    await expect(title).toBeFocused()
    await page.keyboard.type(' brisée')
    await page.keyboard.press('Tab')
    await expect(line).toBeFocused()
    await page.keyboard.press('Tab')
    const first = card(page, 'node-a').getByRole('textbox', { name: 'Réponse 1' })
    await expect(first).toBeFocused()
    await page.keyboard.type(' Très belle.')
    // « + » des mécaniques (20.9 lot A), ×, « ■ Fin » (réponse sans suite), puis « + Réponse ».
    await page.keyboard.press('Tab')
    await expect(card(page, 'node-a').getByRole('button', { name: 'Ajouter une mécanique' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(card(page, 'node-a').getByRole('button', { name: 'Supprimer la réponse 01' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(card(page, 'node-a').getByRole('button', { name: 'Fin : terminer la scène sur la réponse 01' })).toBeFocused()
    await page.keyboard.press('Tab')
    const add = card(page, 'node-a').getByTestId('text-card-add-choice')
    await expect(add).toBeFocused()
    await page.keyboard.press('Enter')
    const second = card(page, 'node-a').getByRole('textbox', { name: 'Réponse 2' })
    await expect(second).toBeFocused()
    await page.keyboard.type('Et la garde ?')

    // ÉCHAP : focus sur la carte, toujours sélectionnée ; ÉCHAP encore : désélection, focus gardé.
    await page.keyboard.press('Escape')
    expect(await focusedIsWrapper(page)).toBe(true)
    expect(await focusedNodeId(page)).toBe('node-a')
    expect(await selectedIds(page)).toEqual(['node-a'])
    // Anneau du token `focus` sur la carte focalisée au clavier.
    expect(await outlineOf(page)).toBe('solid 2px')
    await page.keyboard.press('Escape')
    expect(await selectedIds(page)).toEqual([])
    expect(await focusedNodeId(page)).toBe('node-a')

    const expected = {
      speaker: 'Brugo',
      title: 'La lame brisée',
      line: 'Elle chante encore. *Il sourit.*',
      texts: ['Belle. Très belle.', 'Et la garde ?'],
    }
    const read = async () => {
      const node = (await serverNodes(request, id)).find((n) => n.id === 'node-a')
      return { speaker: node?.speaker, title: node?.title, line: node?.line, texts: node?.choices?.map((c) => c.text) }
    }
    await expect.poll(read, { timeout: E2E_MS.graphLoad }).toEqual(expected)

    await page.reload()
    await expect(card(page, 'START').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await viewCardAt(page, 'node-a', 1)
    const reloaded = card(page, 'node-a')
    await expect(reloaded.getByTestId('dialogue-speaker-read')).toHaveText('Brugo')
    await expect(reloaded.getByTestId('dialogue-title-read')).toHaveText('La lame brisée')
    await expect(reloaded.getByTestId('dialogue-line-read')).toContainText('Il sourit.')
    await expect(reloaded.getByTestId('dialogue-choice-read')).toHaveText(['Belle. Très belle.', 'Et la garde ?'])
  })

  test('pas de piège : TAB après « + Réponse » et « Pourquoi ? » va à la carte suivante ; MAJ+TAB avant le locuteur revient à la carte', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await viewCardAt(page, 'START', 0.8)
    await card(page, 'START').focus()
    await page.keyboard.press('Enter')
    await expect(card(page, 'START').getByRole('textbox', { name: 'Réplique de Forgeron' })).toBeFocused()

    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab')
    expect(await focusedIsWrapper(page)).toBe(true)
    expect(await focusedNodeId(page)).toBe('START')

    await page.keyboard.press('Enter')
    // L'ouverture du champ pose le focus une fois servie : l'attendre, sinon elle reprend le focus au bouton.
    await expect(card(page, 'START').getByRole('textbox', { name: 'Réplique de Forgeron' })).toBeFocused()
    await card(page, 'START').getByTestId('text-card-add-choice').focus()
    await expect(card(page, 'START').getByTestId('text-card-add-choice')).toBeFocused()
    // Dernier arrêt de la carte : « Pourquoi ? » (story 20.21).
    await page.keyboard.press('Tab')
    await expect(card(page, 'START').getByRole('button', { name: /^Pourquoi/ })).toBeFocused()
    await page.keyboard.press('Tab')
    // Lot B : la carte qui suit dans l'ordre du flux (rang 1, la plus haute), pas celle du DOM.
    await expect.poll(() => focusedNodeId(page)).toBe('node-a')
    expect(await focusedIsWrapper(page)).toBe(true)
    expect(await selectedIds(page)).toEqual(['START'])
  })

  test('lot B : TAB depuis la barre de vue, chaque carte une fois dans l’ordre du flux, carte hors champ amenée en vue, sortie puis retour', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, flowDocument(id))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    await expect(card(page, 'START').locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await viewCardAt(page, 'START', 0.8)
    // Le rang 2 est hors de la vue : pas dans le DOM.
    await expect(card(page, 'node-c')).toHaveCount(0)
    const zoom = await currentZoom(page)
    // Fin du chargement : la première réplique est sélectionnée (`useDialogueLoader`) ; TAB n'y change rien.
    await expect.poll(() => selectedIds(page)).toEqual(['START'])
    const selectedBefore = await selectedIds(page)

    await page.getByTestId('scene-view-bar').locator('button').last().focus()
    const visited: string[] = []
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      // Une carte amenée en vue ne prend le focus qu'à une image suivante : attendre qu'il ait quitté la précédente.
      const previous = visited[visited.length - 1]
      if (previous !== undefined) await expect.poll(() => focusedNodeId(page)).not.toBe(previous)
      const nodeId = await focusedNodeId(page)
      if (nodeId === null) {
        if (visited.length > 0) break
        continue
      }
      expect(await focusedIsWrapper(page)).toBe(true)
      visited.push(nodeId)
    }
    expect(visited).toEqual(['START', 'node-a', 'node-b', 'node-c', 'node-d'])
    // Sortie : ni carte, ni lien, ni bout de gouttière.
    const outside = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null
      return {
        isBody: active === document.body,
        inCanvasLayers: !!active?.closest('.react-flow__nodes, .react-flow__edges, .react-flow__edgelabel-renderer'),
      }
    })
    expect(outside).toEqual({ isBody: false, inCanvasLayers: false })
    expect(await currentZoom(page)).toBeCloseTo(zoom, 5)
    expect(await selectedIds(page)).toEqual(selectedBefore)
    // Le renvoi de « node-d » est dessiné en bout de gouttière, que TAB a sauté.
    await expect(page.getByTestId('gutter-link')).not.toHaveCount(0)

    // MAJ+TAB depuis l'élément qui suit le canvas : la dernière carte focalisée, jamais un lien.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedNodeId(page)).toBe('node-d')
    expect(await focusedIsWrapper(page)).toBe(true)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedNodeId(page)).toBe('node-c')
  })

  test('anneau au clavier seulement : un clic sur la carte ou dans la réplique n’en pose aucun', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await viewCardAt(page, 'node-b', 1)
    await card(page, 'node-b').getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    expect(await focusedNodeId(page)).toBe('node-b')
    expect((await outlineOf(page)).startsWith('none')).toBe(true)
    await card(page, 'node-b').getByTestId('dialogue-line-read').click()
    const line = card(page, 'node-b').getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(line).toBeFocused()
    await expect(line).not.toHaveAttribute('data-focus-ring', '')
    expect((await outlineOf(page)).startsWith('none')).toBe(true)
  })

  test('port de réponse lâché dans le vide, « Créer une réplique vide » : curseur dans la réplique, aucune frappe perdue', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await viewCardAt(page, 'node-b', 1)
    const port = card(page, 'node-b').locator('[data-handleid="choice:c-4"]')
    const box = (await port.boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 30, from.y - 10, { steps: 4 })
    await page.mouse.move(from.x + 260, from.y + 160, { steps: 12 })
    await page.mouse.up()
    await page.getByRole('button', { name: 'Créer une réplique vide' }).click()

    const created = page.locator('textarea[aria-label^="Réplique"]')
    await expect(created).toBeFocused({ timeout: E2E_MS.ui })
    await page.keyboard.type('Nouvelle réplique.')
    const createdId = await created.evaluate((el) => el.closest('.react-flow__node')?.getAttribute('data-id') ?? '')
    expect(createdId).not.toBe('')
    // Créée près du bord : la vue l'amène entière dans le canvas.
    const pane = (await page.locator('.react-flow__pane').boundingBox())!
    const createdBox = (await card(page, createdId).boundingBox())!
    expect(createdBox.x).toBeGreaterThanOrEqual(pane.x)
    expect(createdBox.y).toBeGreaterThanOrEqual(pane.y)
    expect(createdBox.x + createdBox.width).toBeLessThanOrEqual(pane.x + pane.width)
    expect(createdBox.y + createdBox.height).toBeLessThanOrEqual(pane.y + pane.height)
    expect(await selectedIds(page)).toEqual([createdId])
    await expect
      .poll(
        async () => {
          const nodes = await serverNodes(request, id)
          return {
            line: nodes.find((n) => n.id === createdId)?.line,
            target: nodes.find((n) => n.id === 'node-b')?.choices?.[0]?.targetNode,
          }
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual({ line: 'Nouvelle réplique.', target: createdId })
  })
})
