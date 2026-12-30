/**
 * Story 20.7 lot A : la vue Graphe d'une scène dessine les cartes de texte (360 px, flux
 * gauche → droite, liens sans étiquette, en-tête seul glissable) ; une carte à valider se
 * garde depuis son pied ; « De haut en bas (ordre d'avant) » range les cartes sous `nodesLR`
 * sans toucher aux positions de `nodes`.
 * Lot B : chrome du board (barrette de zoom à palier, carte, lentille, aide de gestes), cadre
 * des répliques jamais atteintes au palier « situer », un seul chemin entre Script et Graphe,
 * `/graph-editor` redirigé vers la scène.
 * Story 18.5b : un clic dans la réplique d'une carte y pose le curseur ; la saisie survit au rechargement.
 * Story 18.6 : de même pour le texte d'une réponse ; liens et document restent valides. Lot B :
 * « + Réponse » et la suppression au survol (toast « Annuler »), après rechargement.
 * Story 18.7 : locuteur (suggestions de la fiche) et titre dans l'en-tête de la carte, qui reste la
 * zone qui se glisse ; titre au palier « situer ».
 * Story 20.9 lot A : « + » d'une réponse ouvre le popover de mécaniques ; un delta et un test
 * s'écrivent au fil de la saisie, ÉCHAP rend le focus au « + », le document relu les porte.
 * Story 20.19 : un trait hors catalogue est refusé à la saisie, la suggestion s'écrit au clic ; le
 * flag posé est pris au catalogue.
 * Story 20.18 lot C : supprimer une réplique (menu de la carte, Suppr) ne pose aucune question ;
 * le toast « Réplique supprimée · Annuler » la rend.
 * Aucun appel LLM.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-graph'

type Point = { x: number; y: number }
type Layout = { nodes?: Record<string, Point>; nodesLR?: Record<string, Point>; nodesLRDirection?: string }

const longLine = `${'Le forgeron parle longuement de la lame et de son histoire. '.repeat(40)}*Il se tait.*`

const document = (id: string, extraNodes: Array<Record<string, unknown>> = []) => ({
  schemaVersion: '1.2.0',
  title: `Graphe e2e ${id}`,
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron',
      line: longLine,
      choices: [
        { choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-a' },
        { choiceId: 'c-2', text: 'Parlez-moi du marteau.', targetNode: 'node-b' },
      ],
    },
    { id: 'node-a', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante encore.', choices: [{ choiceId: 'c-3', text: 'Belle.' }] },
    { id: 'node-b', title: 'Le marteau', speaker: 'Forgeron', line: 'Il pèse son poids.', choices: [{ choiceId: 'c-4', text: 'Merci.' }] },
    ...extraNodes,
  ],
})

/** Deux répliques reliées entre elles, qu'aucun chemin depuis l'ouverture n'atteint. */
const orphans = [
  { id: 'node-x', title: 'Perdue', speaker: 'Forgeron', line: 'Personne ne vient ici.', choices: [{ choiceId: 'c-5', text: 'Et après ?', targetNode: 'node-y' }] },
  { id: 'node-y', title: 'Perdue aussi', speaker: 'Forgeron', line: 'Ni là.', choices: [{ choiceId: 'c-6', text: 'Fin.' }] },
]

/** Positions haut → bas d'un layout existant (`nodes`) : `node-b` à gauche de `node-a`. */
const topToBottom: Record<string, Point> = {
  START: { x: 0, y: 0 },
  'node-a': { x: 400, y: 400 },
  'node-b': { x: -400, y: 400 },
}

async function seedLayout(request: APIRequestContext, id: string, layout: Layout): Promise<void> {
  let revision = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await request.put(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/layout`, {
      data: { layout, revision },
    })
    if (res.ok()) return
    if (res.status() !== 409) throw new Error(`Seed layout ${res.status()}: ${await res.text()}`)
    const body = (await res.json().catch(() => ({}))) as { revision?: number }
    revision = body.revision ?? revision + 1
  }
  throw new Error(`Seed layout: trop de conflits pour ${id}`)
}

async function serverLayout(request: APIRequestContext, id: string): Promise<Layout> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}/layout`)
  return ((await res.json()) as { layout?: Layout }).layout ?? {}
}

async function storePosition(page: Page, nodeId: string): Promise<Point | null> {
  return page.evaluate((id) => {
    const api = (window as unknown as {
      __graphStoreE2E?: { getState: () => { nodes: Array<{ id: string; position: Point }> } }
    }).__graphStoreE2E
    return api?.getState().nodes.find((n) => n.id === id)?.position ?? null
  }, nodeId)
}

/** Centre la vue sur une carte à 100 % : palier « écrire », carte rendue. */
async function focusAtFullZoom(page: Page, nodeId: string): Promise<void> {
  await page.evaluate((id) => {
    const view = (window as unknown as {
      __graphViewStoreE2E?: {
        getState: () => {
          reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null
        }
      }
    }).__graphViewStoreE2E
    view?.getState().reactFlowInstance?.fitView({ nodes: [{ id }], minZoom: 1, maxZoom: 1 })
  }, nodeId)
  await expect(page.locator(`.react-flow__node[data-id="${nodeId}"] [data-card="text"]`)).toHaveAttribute(
    'data-tier',
    'write',
    { timeout: E2E_MS.ui },
  )
}

async function openSceneGraph(
  page: Page,
  request: APIRequestContext,
  id: string,
  layout?: Layout,
  extraNodes: Array<Record<string, unknown>> = [],
) {
  await seedDocumentWithRetry(request, API_BASE, id, document(id, extraNodes))
  if (layout) await seedLayout(request, id, layout)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
  await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
    timeout: E2E_MS.graphLoad,
  })
}

test.describe('Graphe de la scène — cartes de texte (story 20.7)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('cartes de 360 px de gauche à droite ; seul l’en-tête glisse ; les positions de `nodes` restent intactes', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, { nodes: topToBottom })

    const start = page.locator('.react-flow__node[data-id="START"] [data-card="text"]')
    expect(await start.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(360)
    await expect(page.locator('.react-flow__edge-text')).toHaveCount(0)

    // Première ouverture : disposition des cartes rangée sous `nodesLR`, `nodes` intact.
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)
    const opened = await serverLayout(request, id)
    expect(opened.nodes).toMatchObject(topToBottom)
    expect(opened.nodesLR?.['node-a']?.x).toBeGreaterThan((opened.nodesLR?.START?.x ?? 0) + 360)

    // L'ouverture sélectionne START : sa réplique défile, sans fondu ; désélectionnée, le fondu revient.
    await focusAtFullZoom(page, 'START')
    await expect(start.getByTestId('text-card-grip')).toHaveText('⋮⋮')
    await expect(start.getByTestId('dialogue-line-read')).toHaveCSS('overflow-y', 'auto')
    await expect(start.getByTestId('text-card-read-all')).toHaveCount(0)
    await page.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } })
    await expect(start.getByTestId('text-card-read-all')).toHaveText('▾ LIRE TOUT · CLIC')

    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')
    const before = (await storePosition(page, 'node-a')) as Point

    // Glisser dans le texte : la carte ne bouge pas.
    const line = (await card.getByTestId('text-card-line').boundingBox())!
    await page.mouse.move(line.x + 20, line.y + line.height / 2)
    await page.mouse.down()
    await page.mouse.move(line.x + 220, line.y + line.height / 2 + 80, { steps: 10 })
    await page.mouse.up()
    expect(await storePosition(page, 'node-a')).toEqual(before)

    // Glisser sur une réponse (loin de son port) : la carte ne bouge pas non plus.
    const choice = (await card.getByTestId('text-card-choice').first().boundingBox())!
    await page.mouse.move(choice.x + 40, choice.y + choice.height / 2)
    await page.mouse.down()
    await page.mouse.move(choice.x + 240, choice.y + choice.height / 2 + 80, { steps: 10 })
    await page.mouse.up()
    expect(await storePosition(page, 'node-a')).toEqual(before)

    // Glisser par l'en-tête : la carte bouge et l'enregistrement suit, sous `nodesLR`.
    const header = (await card.getByTestId('text-card-header').boundingBox())!
    await page.mouse.move(header.x + 40, header.y + header.height / 2)
    await page.mouse.down()
    await page.mouse.move(header.x + 240, header.y + header.height / 2 + 120, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => (await storePosition(page, 'node-a'))?.x).toBeGreaterThan(before.x + 100)
    const moved = (await storePosition(page, 'node-a')) as Point
    await expect
      .poll(async () => (await serverLayout(request, id)).nodesLR?.['node-a'], { timeout: E2E_MS.graphLoad })
      .toEqual(moved)
    expect((await serverLayout(request, id)).nodes).toMatchObject(topToBottom)
  })

  test('écrire dans la carte : un clic, la frappe, ÉCHAP, rechargement — le texte est gardé (18.5b)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')

    await card.getByTestId('dialogue-line-read').click()
    const field = card.getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await expect(card.getByTestId('text-card-writing')).toHaveText('EN ÉCRITURE')

    await page.keyboard.press('End')
    await page.keyboard.type(' *Il sourit.*')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(card.getByTestId('text-card-writing')).toHaveCount(0)
    await expect(card.getByTestId('dialogue-line-read')).toContainText('Il sourit.')

    const expected = 'Elle chante encore. *Il sourit.*'
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; line?: string }> } }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.line
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe(expected)

    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await focusAtFullZoom(page, 'node-a')
    await expect(card.getByTestId('dialogue-line-read')).toContainText('Il sourit.')
  })

  test('écrire une réponse dans la carte : un clic, la frappe, ÉCHAP, rechargement — gardée, lien intact (18.6)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'START')
    const card = page.locator('.react-flow__node[data-id="START"]')
    const response = () => card.getByTestId('dialogue-choice-read').nth(1)

    await response().click()
    const field = card.getByRole('textbox', { name: 'Réponse 2' })
    await expect(field).toBeFocused()
    await expect(card.getByTestId('text-card-writing')).toHaveText('EN ÉCRITURE')

    await page.keyboard.press('End')
    await page.keyboard.type(' *Il tend la main.*')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(response()).toContainText('Il tend la main.')

    const expected = 'Parlez-moi du marteau. *Il tend la main.*'
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as {
            document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
          }
          return body.document?.nodes?.find((n) => n.id === 'START')?.choices?.[1]
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual({ choiceId: 'c-2', text: expected, targetNode: 'node-b' })

    // Export Unity inchangé : le document écrit depuis la carte reste conforme au schéma.
    const validation = await request.post(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/validate-schema`)
    expect(validation.status()).toBe(200)
    expect(((await validation.json()) as { is_valid?: boolean }).is_valid).toBe(true)

    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await focusAtFullZoom(page, 'START')
    await expect(response()).toContainText('Il tend la main.')
  })

  test('ajouter et supprimer une réponse dans la carte : « + Réponse », toast « Annuler », rechargement (18.6 lot B)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'START')
    const card = page.locator('.react-flow__node[data-id="START"]')
    const responses = () => card.getByTestId('dialogue-choice-read')
    const startChoices = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      const body = (await res.json()) as {
        document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
      }
      return { nodes: body.document?.nodes?.map((n) => n.id) ?? [], choices: body.document?.nodes?.find((n) => n.id === 'START')?.choices }
    }

    await card.getByRole('button', { name: '+ Réponse' }).click()
    const field = card.getByRole('textbox', { name: 'Réponse 3' })
    await expect(field).toBeFocused()
    await page.keyboard.type('Je reviendrai.')
    await page.keyboard.press('Escape')
    await expect(responses().nth(2)).toHaveText('Je reviendrai.')
    await expect
      .poll(async () => (await startChoices()).choices?.[2], { timeout: E2E_MS.graphLoad })
      .toEqual({ choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: 'Je reviendrai.', targetNode: 'END' })
    const validation = await request.post(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/validate-schema`)
    expect(((await validation.json()) as { is_valid?: boolean }).is_valid).toBe(true)

    // Supprimer au survol, puis « Annuler » du toast : la réponse revient avec sa suite.
    await card.getByTestId('text-card-choice').nth(0).hover()
    await card.getByRole('button', { name: 'Supprimer la réponse 01' }).click()
    await expect(responses()).toHaveCount(2)
    const toast = page.getByTestId('scene-toast').getByText('Réponse supprimée')
    await expect(toast).toBeVisible()
    // Le bouton ↶ de la barre porte aussi le nom « Annuler CTRL+Z » : viser le libellé du toast.
    await page.getByRole('button').filter({ hasText: /^AnnulerCTRL\+Z$/ }).click()
    await expect(responses()).toHaveCount(3)
    await expect(responses().nth(0)).toHaveText('Montrez-moi la lame.')
    await expect(page.locator('.react-flow__edge')).not.toHaveCount(0)

    // Supprimer pour de bon : la suite reste dans le graphe, détachée.
    await card.getByTestId('text-card-choice').nth(0).hover()
    await card.getByRole('button', { name: 'Supprimer la réponse 01' }).click()
    await expect(responses()).toHaveCount(2)
    await expect
      .poll(async () => startChoices(), { timeout: E2E_MS.graphLoad })
      .toEqual({
        nodes: ['START', 'node-a', 'node-b'],
        choices: [
          { choiceId: 'c-2', text: 'Parlez-moi du marteau.', targetNode: 'node-b' },
          { choiceId: expect.stringMatching(/^choice_START_[0-9a-f]{8}$/), text: 'Je reviendrai.', targetNode: 'END' },
        ],
      })

    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await focusAtFullZoom(page, 'START')
    await expect(responses()).toHaveText(['Parlez-moi du marteau.', 'Je reviendrai.'])
  })

  // Le clic qui pose la demande d'édition remonte au canvas, qui change la sélection après elle.
  test('emplacement d’une carte : le clic « taper » ouvre la réplique créée, la frappe y arrive', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, undefined, [
      {
        id: 'node-t',
        speaker: 'Forgeron',
        line: 'Soulève-la.',
        choices: [{ choiceId: 'c-7', text: 'Soulever la lame.', test: 'Force:12', testSuccessNode: 'node-a' }],
      },
    ])
    await focusAtFullZoom(page, 'node-t')
    const card = page.locator('.react-flow__node[data-id="node-t"]')
    await card.getByTestId('text-card-to-write').first().click()
    await card.getByTestId('write-slot-type').click()
    await expect(page.getByRole('textbox', { name: /^Réplique/ })).toBeFocused()
    await page.keyboard.type('Écoutez-la.')
    await page.keyboard.press('Escape')
    await expect(page.locator('.react-flow__node').filter({ hasText: 'Écoutez-la.' })).toHaveCount(1)
  })

  test('« + Réponse » d’une carte, une carte d’avant sélectionnée : le champ s’ouvre, la frappe y arrive', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    const cardOf = (nodeId: string) => page.locator(`.react-flow__node[data-id="${nodeId}"]`)
    await focusAtFullZoom(page, 'node-a')
    await cardOf('node-a').getByTestId('dialogue-line-read').click()
    await page.keyboard.press('Escape')
    await expect(cardOf('node-a')).toHaveClass(/selected/)
    await focusAtFullZoom(page, 'node-b')
    await cardOf('node-b').getByRole('button', { name: '+ Réponse' }).click()
    await expect(cardOf('node-b').getByRole('textbox', { name: 'Réponse 2' })).toBeFocused()
    await page.keyboard.type('Je le prends.')
    await page.keyboard.press('Escape')
    await expect(cardOf('node-b').getByTestId('dialogue-choice-read').nth(1)).toHaveText('Je le prends.')
  })

  test('supprimer une réplique sans modale : menu puis toast « Annuler » de 6 s, puis Suppr, relu par GET (20.18 lot C)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    const persistedIds = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      const body = (await res.json()) as { document?: { nodes?: Array<{ id: string }> } }
      return body.document?.nodes?.map((n) => n.id) ?? []
    }
    await focusAtFullZoom(page, 'node-b')
    const card = page.locator('.react-flow__node[data-id="node-b"]')

    // Menu de la carte : aucune question, le toast propose d'annuler, barre de décompte comprise.
    await card.getByTestId('text-card-header').click({ button: 'right' })
    await page.getByRole('menu', { name: 'Actions sur la réplique' }).getByRole('menuitem', { name: 'Supprimer' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const toast = page.getByTestId('scene-toast-region').getByTestId('scene-toast')
    await expect(toast).toContainText('Réplique supprimée')
    await expect(toast.getByTestId('toast-countdown')).toBeVisible()
    await toast.getByRole('button').filter({ hasText: /^AnnulerCTRL\+Z$/ }).click()
    await expect(card).toHaveCount(1)
    await expect.poll(persistedIds, { timeout: E2E_MS.graphLoad }).toEqual(['START', 'node-a', 'node-b'])

    // Suppr sur la carte sélectionnée : même geste, sans modale ; le document relu ne l'a plus.
    await focusAtFullZoom(page, 'node-b')
    await card.getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    await page.keyboard.press('Delete')
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(toast).toContainText('Réplique supprimée')
    await expect.poll(persistedIds, { timeout: E2E_MS.graphLoad }).toEqual(['START', 'node-a'])
  })

  test('mécaniques d’une réponse : « + », Respect +1 et un test, ÉCHAP, relu par GET (20.9 lot A)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')
    const add = card.getByRole('button', { name: 'Ajouter une mécanique' })
    await add.click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await expect(popover).toContainText(/Mécaniques — réponse 01, La lame/i)
    await expect(popover).toContainText('ENREGISTRÉ AU FIL DE LA SAISIE')

    await popover.getByRole('button', { name: 'Ajouter : Respect' }).click()
    await popover.getByRole('spinbutton', { name: 'Respect' }).fill('1')
    await expect(card.getByRole('button', { name: 'Respect +1' })).toBeVisible()

    await popover.getByRole('button', { name: 'Ajouter : Test' }).click()
    await popover.getByLabel('Caractéristique').fill('Intelligence')
    await popover.getByLabel('Compétence').fill('Artisanat')
    await popover.getByLabel('Difficulté', { exact: true }).fill('12')
    await expect(popover).toContainText('4 ISSUES · CHACUNE SA SUITE')
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)
    await expect(add).toBeFocused()
    await expect(card.getByRole('button', { name: 'À écrire : les 4 issues de la réponse 01' })).toBeVisible()
    // Dans le store, une réponse testée n'a pas de `targetNode`.
    const storeChoice = await page.evaluate(() => {
      const api = (window as unknown as {
        __graphStoreE2E?: { getState: () => { document: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> } | null } }
      }).__graphStoreE2E
      return api?.getState().document?.nodes?.find((n) => n.id === 'node-a')?.choices?.[0]
    })
    expect(storeChoice).toEqual({ choiceId: 'c-3', text: 'Belle.', respectDelta: 1, test: 'Intelligence+Artisanat:12' })

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as {
            document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
          }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.choices?.[0]
        },
        { timeout: E2E_MS.graphLoad },
      )
      // Le fichier non plus : l'enregistrement n'ajoute pas de cible à une réponse testée.
      .toEqual({ choiceId: 'c-3', text: 'Belle.', respectDelta: 1, test: 'Intelligence+Artisanat:12' })
  })

  test('trait tiré du catalogue : « Empatique » refusé, non écrit ; « Au catalogue : Empathique » écrit, relu par GET (20.19)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')
    await card.getByRole('button', { name: 'Ajouter une mécanique' }).click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await popover.getByRole('button', { name: 'Ajouter : Trait requis' }).click()
    await popover.getByRole('button', { name: 'Ajouter un trait requis' }).click()
    const trait = popover.getByLabel('Trait', { exact: true })
    await trait.fill('Empatique')
    await expect(popover.getByRole('alert')).toHaveText("« Empatique » n'est pas au catalogue des traits : saisie refusée.")
    await expect(trait).toHaveAttribute('aria-invalid', 'true')
    await expect(popover).toContainText('HORS CATALOGUE — NON ENREGISTRÉ')
    const storeTraits = () =>
      page.evaluate(() => {
        const api = (window as unknown as {
          __graphStoreE2E?: { getState: () => { nodes: Array<{ id: string; data?: { choices?: Array<Record<string, unknown>> } }> } }
        }).__graphStoreE2E
        if (!api) throw new Error('window.__graphStoreE2E absent')
        return api.getState().nodes.find((n) => n.id === 'node-a')?.data?.choices?.[0]?.traitRequirements
      })
    expect(await storeTraits()).toEqual([{ trait: '', minValue: 0 }])

    await popover.getByTestId('catalog-refusal').getByRole('button', { name: 'Empathique' }).click()
    await expect(trait).toHaveValue('Empathique')
    await expect(popover).toContainText('ENREGISTRÉ AU FIL DE LA SAISIE')
    await popover.getByLabel('Minimum').fill('5')
    await expect(card.getByRole('button', { name: 'Empathique ≥ 5' })).toBeVisible()

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as {
            document?: { nodes?: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }
          }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.choices?.[0]?.traitRequirements
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual([{ trait: 'Empathique', minValue: 5 }])
  })

  test('lentille Technique : L, carte technique, POSE au clavier écrit un flag du catalogue relu par GET, L revient au texte (20.9 lot B)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'node-a')
    const node = page.locator('.react-flow__node[data-id="node-a"]')
    const card = node.locator('[data-card="text"]')
    await node.focus()
    await page.keyboard.press('l')
    await expect(card).toHaveAttribute('data-lens', 'technique')
    const lens = page.getByTestId('scene-view-bar').getByRole('group', { name: 'Lentille' })
    await expect(lens.getByRole('button', { name: 'TECHNIQUE' })).toHaveAttribute('aria-pressed', 'true')
    await expect(card.getByTestId('text-card-node-id')).toHaveText('node-a')
    await expect(card.getByRole('button', { name: 'ENTRÉE : toujours atteignable' })).toBeVisible()

    const pose = card.getByRole('button', { name: /^POSE : / })
    await expect(pose).toHaveText('—')
    await pose.focus()
    await page.keyboard.press('Enter')
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réplique' })
    await expect(popover).toContainText(/Mécaniques — réplique, La lame/i)
    await expect(popover.getByRole('combobox', { name: 'Flag posé' })).toBeFocused()
    // Un flag du catalogue (`FlagCatalog.csv`) : un flag inconnu serait refusé (story 20.19).
    await page.keyboard.type('cadran_emporte')
    await page.keyboard.press('Enter')
    await expect(popover.getByRole('combobox', { name: 'Flag posé' })).toHaveValue('CADRAN_EMPORTE')
    await expect(popover.getByTestId('line-mechanics-footer')).toHaveText('ENREGISTRÉ AU FIL DE LA SAISIE')
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)
    await expect(pose).toBeFocused()
    await expect(pose).toHaveText('CADRAN_EMPORTE')

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: Array<Record<string, unknown>> } }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.consequences
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toEqual({ flag: 'CADRAN_EMPORTE' })

    // L depuis la carte (pas depuis un champ) ramène la vue texte.
    await node.focus()
    await page.keyboard.press('l')
    await expect(card).toHaveAttribute('data-lens', 'texte')
    await expect(lens.getByRole('button', { name: 'TEXTE' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('locuteur et titre dans l’en-tête : un clic écrit, un glisser déplace, rechargement (18.7)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)
    await focusAtFullZoom(page, 'START')
    const card = page.locator('.react-flow__node[data-id="START"]')
    const speaker = card.getByTestId('dialogue-speaker-read')
    const title = card.getByTestId('dialogue-title-read')
    const savedStart = async () => {
      const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
      const body = (await res.json()) as { document?: { nodes?: Array<Record<string, unknown>> } }
      return body.document?.nodes?.find((n) => n.id === 'START')
    }
    const before = await savedStart()

    // Titre : « Sans titre » s'écrit en un clic ; un tremblement de souris reste un clic.
    await expect(title).toHaveText('Sans titre')
    const titleBox = (await title.boundingBox())!
    await page.mouse.move(titleBox.x + 20, titleBox.y + titleBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(titleBox.x + 21, titleBox.y + titleBox.height / 2)
    await page.mouse.up()
    const titleField = card.getByRole('textbox', { name: 'Titre' })
    await expect(titleField).toBeFocused()
    await expect(titleField).toHaveValue('')
    await expect(card.getByTestId('text-card-writing')).toHaveText('EN ÉCRITURE')
    await page.keyboard.type('Le marteau fendu')
    await page.keyboard.press('Enter')
    await expect(titleField).toHaveCount(0)
    await expect(title).toHaveText('Le marteau fendu')

    // Le curseur se pose au point cliqué, pas en fin de texte.
    const written = (await title.boundingBox())!
    await page.mouse.click(written.x + 6, written.y + written.height / 2)
    await expect(titleField).toBeFocused()
    expect(await titleField.evaluate((el) => (el as HTMLInputElement).selectionStart)).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')

    // Locuteur : la suggestion de la fiche, au clavier, rend sa graphie.
    await speaker.click()
    const speakerField = card.getByRole('combobox', { name: 'Locuteur' })
    await expect(speakerField).toBeFocused()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('passante')
    await page.keyboard.press('Enter')
    await expect(speaker).toHaveText('passante')
    await expect(speaker).toHaveCSS('text-transform', 'uppercase')
    await speaker.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('FORGE')
    const option = page.getByRole('option', { name: 'Forgeron', exact: true })
    await expect(option).toBeInViewport()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(speaker).toHaveText('Forgeron')
    await speaker.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Korga')
    await page.keyboard.press('Escape')

    await expect
      .poll(savedStart, { timeout: E2E_MS.graphLoad })
      .toEqual({ ...before, speaker: 'Korga', title: 'Le marteau fendu' })
    const validation = await request.post(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/validate-schema`)
    expect(validation.status()).toBe(200)
    expect(((await validation.json()) as { is_valid?: boolean }).is_valid).toBe(true)

    // Un glisser parti du titre déplace la carte, sans ouvrir de champ.
    const from = (await storePosition(page, 'START'))!
    const grip = (await title.boundingBox())!
    await page.mouse.move(grip.x + 20, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + 60, grip.y + 40, { steps: 6 })
    await page.mouse.move(grip.x + 100, grip.y + 80, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await storePosition(page, 'START'))!.x).toBeGreaterThan(from.x + 40)
    await expect(card.locator('input')).toHaveCount(0)

    await page.reload()
    await expect(card.locator('[data-card="text"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    await focusAtFullZoom(page, 'START')
    await expect(speaker).toHaveText('Korga')
    await expect(title).toHaveText('Le marteau fendu')
  })

  test('en-tête sur deux lignes : un appui sur le titre, puis dans la réplique, ouvre ce qui est visé (18.7)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    const longTitle = 'Le marteau fendu de la vieille forge du nord'
    await openSceneGraph(page, request, id, undefined, [
      { id: 'node-long', title: longTitle, speaker: 'Seigneuresse Uresaïr', line: 'Courte.', choices: [{ choiceId: 'c-9', text: 'Oui.' }] },
    ])
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.['node-long']), { timeout: E2E_MS.graphLoad })
      .toBe(true)
    await focusAtFullZoom(page, 'node-long')
    const card = page.locator('.react-flow__node[data-id="node-long"]')
    const speakerRead = card.getByTestId('dialogue-speaker-read')
    const titleRead = card.getByTestId('dialogue-title-read')
    /** Appui tenu le temps que la page se redessine, puis relâché sans bouger. */
    const press = async (x: number, y: number) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.mouse.up()
    }

    const oneLine = (await titleRead.boundingBox())!
    await speakerRead.click()
    await expect(card.getByRole('combobox', { name: 'Locuteur' })).toBeFocused()
    // Nom hors fiche : sans suggestion, rien ne couvre le titre passé à la ligne.
    await card.getByRole('combobox', { name: 'Locuteur' }).fill('Vieille passante du nord')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    const secondLine = (await titleRead.boundingBox())!
    expect(secondLine.y).toBeGreaterThan(oneLine.y + 8)
    await press(secondLine.x + 40, secondLine.y + secondLine.height - 3)
    await expect(card.getByRole('textbox', { name: 'Titre' })).toBeFocused()
    await expect(card.getByRole('combobox')).toHaveCount(0)

    // Bas de la réplique : l'en-tête ne se replie pas sous l'appui, elle reste sous le pointeur.
    const line = (await card.getByTestId('dialogue-line-read').boundingBox())!
    await press(line.x + 20, line.y + line.height - 3)
    await expect(card.getByRole('textbox', { name: /^Réplique/ })).toBeFocused()
    await expect(card.locator('input')).toHaveCount(0)
    await expect(titleRead).toHaveText(longTitle)
  })

  test('carte à valider : « Garder » depuis son pied', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)

    // L'état « à valider » naît d'une génération (LLM) : posé ici directement dans le store.
    await page.evaluate(() => {
      const api = (window as unknown as {
        __graphStoreE2E?: {
          getState: () => { nodes: Array<{ id: string; data: Record<string, unknown> }> }
          setState: (partial: Record<string, unknown>) => void
        }
      }).__graphStoreE2E
      const nodes = api?.getState().nodes ?? []
      api?.setState({
        nodes: nodes.map((n) => (n.id === 'node-a' ? { ...n, data: { ...n.data, status: 'pending' } } : n)),
      })
    })
    await focusAtFullZoom(page, 'node-a')

    const card = page.locator('.react-flow__node[data-id="node-a"] [data-card="text"]')
    await expect(card).toHaveAttribute('data-status', 'pending')
    const footer = card.getByTestId('text-card-pending-actions')
    await expect(footer.getByRole('button')).toHaveText(['Garder', 'Régénérer', 'Rejeter', 'Consigne'])

    await footer.getByRole('button', { name: 'Garder' }).click()
    await expect(card).toHaveAttribute('data-status', 'accepted', { timeout: E2E_MS.ui })
    await expect(footer).toHaveCount(0)
  })

  test('carte à valider retouchée : toujours « À valider », pied sous le champ, texte gardé au rechargement (18.11)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    // L'état « à valider » naît d'une génération (LLM) et ne vit que dans le store : posé ici.
    await page.evaluate(() => {
      const api = (window as unknown as {
        __graphStoreE2E?: {
          getState: () => { nodes: Array<{ id: string; data: Record<string, unknown> }> }
          setState: (partial: Record<string, unknown>) => void
        }
      }).__graphStoreE2E
      const nodes = api?.getState().nodes ?? []
      api?.setState({
        nodes: nodes.map((n) => (n.id === 'node-a' ? { ...n, data: { ...n.data, status: 'pending' } } : n)),
      })
    })
    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"] [data-card="text"]')
    const footer = card.getByTestId('text-card-pending-actions')

    await card.getByTestId('dialogue-line-read').click()
    const field = card.getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Retouchée.')
    // En écriture, le pied reste dans le flux, sous le champ : jamais par-dessus.
    const fieldBox = (await field.boundingBox())!
    const footerBox = (await footer.boundingBox())!
    expect(footerBox.y).toBeGreaterThanOrEqual(fieldBox.y + fieldBox.height)
    await page.keyboard.press('Escape')

    await expect(field).toHaveCount(0)
    await expect(card).toHaveAttribute('data-status', 'pending')
    await expect(card.getByTestId('text-card-header')).toContainText('À valider')
    await expect(footer.getByRole('button')).toHaveText(['Garder', 'Régénérer', 'Rejeter', 'Consigne'])
    const readBox = (await card.getByTestId('dialogue-line-read').boundingBox())!
    expect((await footer.boundingBox())!.y).toBeGreaterThanOrEqual(readBox.y + readBox.height)

    const expected = 'Elle chante encore. Retouchée.'
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; line?: string }> } }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.line
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe(expected)
    await expect(card).toHaveAttribute('data-status', 'pending')

    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await focusAtFullZoom(page, 'node-a')
    await expect(card.getByTestId('dialogue-line-read')).toHaveText(expected)
  })

  test('lasso (MAJ + glisser) sur dix cartes pendant l’écriture : champ fermé, aucun champ monté, texte gardé (18.11)', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    // Huit répliques de plus, en chaîne hors du chemin de l'ouverture : onze cartes.
    const chain = Array.from({ length: 8 }, (_, i) => ({
      id: `node-l${i}`,
      title: `Suite ${i}`,
      speaker: 'Forgeron',
      line: `Suite numéro ${i}.`,
      ...(i < 7 ? { nextNode: `node-l${i + 1}` } : {}),
    }))
    await openSceneGraph(page, request, id, undefined, chain)
    await focusAtFullZoom(page, 'node-a')
    const card = page.locator('.react-flow__node[data-id="node-a"]')
    await card.getByTestId('dialogue-line-read').click()
    const field = card.getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Avant le lasso.')

    // Toutes les cartes dans la vue, avec une marge de pane vide autour pour le lasso.
    await page.evaluate(() => {
      const view = (window as unknown as {
        __graphViewStoreE2E?: {
          getState: () => { reactFlowInstance: { fitView: (options: Record<string, unknown>) => void } | null }
        }
      }).__graphViewStoreE2E
      view?.getState().reactFlowInstance?.fitView({ padding: 0.3, duration: 0 })
    })
    await expect(page.locator('.react-flow__node [data-card="text"]')).toHaveCount(11, { timeout: E2E_MS.ui })
    await expect(field).toBeVisible()

    // Lasso réel. `selectionOnDrag` n'a d'effet qu'avec `panOnDrag` à faux (React Flow 11 :
    // `selectionKeyPressed || (selectionOnDrag && panOnDrag !== true)`) : sur ce canvas, un glisser
    // nu déplace la vue, le lasso se tire MAJ tenue. React Flow écoute MAJ même dans un champ.
    // Départ hors de tout nœud, cadre « JAMAIS ATTEINTES » compris : sur le pane.
    const pane = (await page.locator('.react-flow__pane').boundingBox())!
    const bounds = await page.locator('.react-flow__node').evaluateAll((elements) =>
      elements.reduce(
        (acc, el) => {
          const r = el.getBoundingClientRect()
          return {
            left: Math.min(acc.left, r.left),
            top: Math.min(acc.top, r.top),
            right: Math.max(acc.right, r.right),
            bottom: Math.max(acc.bottom, r.bottom),
          }
        },
        { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
      ),
    )
    const from = { x: Math.max(pane.x + 2, bounds.left - 12), y: Math.max(pane.y + 2, bounds.top - 12) }
    const to = {
      x: Math.min(pane.x + pane.width - 2, bounds.right + 12),
      y: Math.min(pane.y + pane.height - 2, bounds.bottom + 12),
    }
    expect(
      await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('react-flow__pane'), from),
    ).toBe(true)
    await page.mouse.move(from.x, from.y)
    await page.keyboard.down('Shift')
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 20 })
    await page.mouse.up()
    await page.keyboard.up('Shift')

    const selected = () =>
      page.evaluate(
        () =>
          (window as unknown as {
            __graphStoreE2E?: { getState: () => { selectedNodeIds: string[] } }
          }).__graphStoreE2E?.getState().selectedNodeIds ?? [],
      )
    await expect.poll(async () => (await selected()).length, { timeout: E2E_MS.ui }).toBeGreaterThanOrEqual(10)
    expect(await selected()).toContain('node-a')
    await expect(page.locator('.react-flow__node textarea, .react-flow__node input')).toHaveCount(0)
    await expect(page.getByTestId('text-card-writing')).toHaveCount(0)

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { nodes?: Array<{ id: string; line?: string }> } }
          return body.document?.nodes?.find((n) => n.id === 'node-a')?.line
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe('Elle chante encore. Avant le lasso.')
  })

  test("« De haut en bas (ordre d'avant) » : frères rangés comme avant, sous nodesLR", async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, { nodes: topToBottom })
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)

    await page.getByRole('button', { name: 'Disposer : choisir la direction' }).click()
    const listbox = page.getByRole('listbox', { name: 'Direction de la disposition' })
    await expect(listbox.getByRole('option', { name: 'De gauche à droite' })).toBeVisible()
    await expect(listbox.getByRole('option', { name: /^(TB|BT|RL) / })).toHaveCount(0)
    await listbox.getByRole('option', { name: "De haut en bas (ordre d'avant)" }).click()

    await expect
      .poll(async () => {
        const [s, a, b] = await Promise.all(['START', 'node-a', 'node-b'].map((n) => storePosition(page, n)))
        return Boolean(s && a && b && a.y > s.y && b.y > s.y && b.x + 360 <= a.x)
      })
      .toBe(true)
    const laidOut = (await storePosition(page, 'node-a')) as Point
    await expect
      .poll(async () => (await serverLayout(request, id)).nodesLR?.['node-a'], { timeout: E2E_MS.graphLoad })
      .toEqual(laidOut)
    expect((await serverLayout(request, id)).nodes).toMatchObject(topToBottom)
    expect((await serverLayout(request, id)).nodesLRDirection).toBe('TB')

    // Réouverture : « Disposer ▾ » montre la direction enregistrée.
    await page.reload()
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })
    await page.getByRole('button', { name: 'Disposer : choisir la direction' }).click()
    await expect(
      page
        .getByRole('listbox', { name: 'Direction de la disposition' })
        .getByRole('option', { name: "De haut en bas (ordre d'avant)" })
    ).toHaveAttribute('aria-selected', 'true', { timeout: E2E_MS.graphLoad })
  })

  test('chrome du board : « 100 % · ÉCRIRE », carte, lentille TEXTE · TECHNIQUE, aide de gestes en Graphe seulement', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id)
    await focusAtFullZoom(page, 'START')

    await expect(page.getByTestId('graph-zoom-level')).toHaveText('100 % · ÉCRIRE')
    await expect(page.getByRole('button', { name: 'AJUSTER' })).toBeVisible()
    await expect(page.getByTestId('graph-scene-minimap-title')).toHaveText('CARTE · 3 RÉPLIQUES')
    const minimap = (await page.getByTestId('graph-scene-minimap').boundingBox())!
    expect([Math.round(minimap.width), Math.round(minimap.height)]).toEqual([196, 118])

    const viewBar = page.getByTestId('scene-view-bar')
    const lens = viewBar.getByRole('group', { name: 'Lentille' })
    await expect(lens.getByRole('button', { name: 'TEXTE' })).toHaveAttribute('aria-pressed', 'true')
    await expect(lens.getByRole('button', { name: 'TECHNIQUE' })).toHaveAttribute('aria-pressed', 'false')
    await expect(lens.getByRole('button', { name: 'TECHNIQUE' })).not.toHaveAttribute('aria-disabled', /.*/)
    await expect(lens.getByText('TOUCHE L')).toBeVisible()

    await expect(page.getByTestId('scene-gesture-hint')).toHaveText(
      'CLIC DANS LE TEXTE : ÉCRIRE · EN-TÊTE : DÉPLACER · L : TECHNIQUE',
    )
    await expect(page.getByTestId('scene-word-count')).toBeVisible()
    // Barre plus étroite : chaque geste se lit entier ou ne se montre pas, jamais coupé.
    const gestures = page.getByTestId('scene-gesture-hint').locator('> span')
    const shownGestures = () =>
      gestures.evaluateAll((pieces) =>
        pieces.map((piece) => {
          const box = piece.getBoundingClientRect()
          const frame = piece.parentElement!.parentElement!.getBoundingClientRect()
          if (box.top >= frame.bottom) return 'absent'
          return box.right <= frame.right + 0.5 ? 'entier' : 'coupé'
        }),
      )
    const seen = new Set<string>()
    for (const width of [1920, 1440, 1400, 1360, 1320, 1280, 1180, 1100]) {
      await page.setViewportSize({ width, height: 900 })
      for (const state of await shownGestures()) seen.add(state)
    }
    expect([...seen].sort()).toEqual(['absent', 'entier'])
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.getByRole('button', { name: 'SCRIPT' }).click()
    await expect(page).toHaveURL(/vue=script/)
    await expect(page.getByTestId('scene-gesture-hint')).toHaveCount(0)
    await expect(viewBar.getByRole('group', { name: 'Lentille' })).toHaveCount(0)
  })

  test('palier « situer » : cadre pointillé « ▲ JAMAIS ATTEINTES — 2 » autour des répliques orphelines', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await openSceneGraph(page, request, id, undefined, orphans)
    // Première ouverture : laisser la disposition des cartes s'enregistrer (elle recentre la vue).
    await expect
      .poll(async () => Boolean((await serverLayout(request, id)).nodesLR?.START), { timeout: E2E_MS.graphLoad })
      .toBe(true)

    await focusAtFullZoom(page, 'START')
    await expect(page.getByTestId('unreached-frame')).toHaveCount(0)

    // « − » de la barrette jusqu'au palier « situer » (sous 40 %).
    const level = page.getByTestId('graph-zoom-level')
    for (let i = 0; i < 12 && !/SITUER$/.test((await level.textContent()) ?? ''); i++) {
      await page.getByRole('button', { name: 'Dézoomer' }).click()
      await page.waitForTimeout(250)
    }
    await expect(level).toHaveText(/^\d+ % · SITUER$/, { timeout: E2E_MS.ui })
    expect(Number((await level.textContent())?.split(' ')[0])).toBeLessThan(40)
    // Story 18.7 : le titre, puis la première phrase.
    await expect(page.locator('.react-flow__node[data-id="node-a"]')).toContainText(/La lame[\s\S]*Elle chante encore\./)
    const frame = page.getByTestId('unreached-frame')
    await expect(frame).toHaveCount(1)
    await expect(frame).toContainText('▲ JAMAIS ATTEINTES — 2')
    await expect(page.getByTestId('graph-scene-minimap-title')).toHaveText('CARTE · 5 RÉPLIQUES')

    // Le cadre englobe les deux cartes et ne se sélectionne pas.
    const box = (await frame.boundingBox())!
    for (const nodeId of ['node-x', 'node-y']) {
      const card = (await page.locator(`.react-flow__node[data-id="${nodeId}"]`).boundingBox())!
      expect(card.x).toBeGreaterThanOrEqual(box.x - 1)
      expect(card.y).toBeGreaterThanOrEqual(box.y - 1)
      expect(card.x + card.width).toBeLessThanOrEqual(box.x + box.width + 1)
      expect(card.y + card.height).toBeLessThanOrEqual(box.y + box.height + 1)
    }
    await expect(page.locator('.react-flow__node-unreachedFrame')).toHaveCSS('pointer-events', 'none')
  })

  test('un seul chemin : ALT+2 sélectionne la dernière réplique lue, ALT+1 vers une carte hors du chemin lu prend le plus court', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, document(id))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })

    const selected = () =>
      page.evaluate(() => {
        const api = (window as unknown as { __graphStoreE2E?: { getState: () => { selectedNodeId: string | null } } })
          .__graphStoreE2E
        return api?.getState().selectedNodeId ?? null
      })

    // Chemin par défaut : 01 partout → START › La lame.
    await page.keyboard.press('Alt+2')
    await expect(page).toHaveURL(/vue=graphe/)
    await expect.poll(selected).toBe('node-a')

    // Choisir « Le marteau » à la souris, par l'en-tête de sa carte (son bord : au milieu, le clic ouvre le titre).
    await focusAtFullZoom(page, 'node-b')
    await page.locator('.react-flow__node[data-id="node-b"]').getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    await expect.poll(selected).toBe('node-b')
    await page.keyboard.press('Alt+1')
    await expect(page).toHaveURL(/vue=script/)
    await expect(page.getByRole('article', { name: 'Réplique Le marteau de Forgeron' })).toBeInViewport()
    await expect(page.getByRole('article', { name: 'Réplique La lame de Forgeron' })).toHaveCount(0)
  })

  test('/graph-editor/:id redirige vers la scène en vue Graphe, /graph-editor vers l’Accueil', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, document(id))
    await page.goto(`/graph-editor/${encodeURIComponent(id)}`)
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${id}&vue=graphe$`))
    await expect(page.locator('.react-flow__node[data-id="START"] [data-card="text"]')).toBeVisible({
      timeout: E2E_MS.graphLoad,
    })

    await page.goto('/graph-editor')
    await expect(page).toHaveURL(/\/scene(\?vue=graphe)?$/)
    await expect(page.getByTestId('scene-home')).toBeVisible({ timeout: E2E_MS.ui })
  })
})
