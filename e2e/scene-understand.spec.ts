/**
 * Comprendre sur place (story 11.3) : définition d'un terme dépliée sous son champ, raison d'une action
 * inactive, nom d'un bouton sans texte, export refusé, pannes et « Réessayer » ; au clavier, à la souris
 * et au doigt. Pannes simulées dans le navigateur, aucun appel LLM.
 */
import { test, expect, type Locator, type Page, type Route } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures cadrées (absent : aucune capture). */
const CAPTURES_DIR = process.env.UNDERSTAND_CAPTURES_DIR
const GRAPH_API = '**/api/v1/unity-dialogues/graph'
const TOO_MANY = 'Trop de choix : maximum 8 choix autorisés pour un nœud Unity.'

const SCENE = {
  schemaVersion: '1.1.0',
  title: 'Le passeur du lac',
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'LE PASSEUR',
      line: 'Trois pièces la traversée.',
      choices: [
        { choiceId: 'payer', text: 'Payer les trois pièces.', targetNode: 'node-rive' },
        { choiceId: 'lac', text: 'Lui demander ce que cache le lac.' },
      ],
    },
    { id: 'node-rive', title: 'La rive nord', speaker: 'LE PASSEUR', line: 'Personne ne pêche au nord du lac.' },
  ],
}
/** Neuf réponses dans la seconde réplique : le schéma Unity les refuse. */
const REFUSED_SCENE = {
  ...SCENE,
  nodes: [SCENE.nodes[0], { ...SCENE.nodes[1], choices: Array.from({ length: 9 }, (_, i) => ({ choiceId: `r${i + 1}`, text: `Réponse ${i + 1}.` })) }],
}

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function capture(page: Page, name: string, target: Locator) {
  if (!CAPTURES_DIR) return
  await target.screenshot({ path: `${CAPTURES_DIR}/11.3-${name}.png` })
}

test.describe('Comprendre sur place', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  let id = ''

  test.afterEach(async ({ request }) => {
    if (id) await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    id = ''
  })

  test.describe('au bureau', () => {
    test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: E2E_MS.action })

    test('« ? » d’une mécanique au clavier : lien en nouvel onglet, saisie gardée, ÉCHAP en deux temps', async ({
      page,
      request,
      context,
    }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await gotoSceneGraphAndWaitForDocument(page, id)
      const card = await showCardAtFullZoom(page, 'START')
      await card.getByRole('button', { name: 'Ajouter une mécanique' }).nth(1).click()
      const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
      await popover.getByRole('button', { name: 'Ajouter : Trait requis' }).click()
      await popover.getByRole('button', { name: 'Ajouter un trait requis' }).click()
      await popover.getByLabel('Trait', { exact: true }).fill('Trait inventé')

      const help = popover.getByRole('button', { name: 'Aide : Trait requis' })
      await help.hover()
      await expect(popover.getByTestId('field-help')).toHaveCount(0)
      await help.focus()
      await page.keyboard.press('Enter')
      const note = popover.getByTestId('field-help')
      await expect(note).toContainText('Réponse verrouillée si le trait du PJ est inférieur au minimum.')
      await capture(page, 'mecanique-aide', popover)

      const [tab] = await Promise.all([context.waitForEvent('page'), note.getByRole('link').click()])
      await expect(tab).toHaveURL(/\/aide\?guide=mecaniques#/)
      await expect(tab.getByTestId('help-guide')).toBeVisible({ timeout: E2E_MS.ui })
      await tab.close()
      await expect(popover.getByLabel('Trait', { exact: true })).toHaveValue('Trait inventé')

      await help.focus()
      await page.keyboard.press('Escape')
      await expect(note).toHaveCount(0)
      await expect(popover).toBeVisible()
      await expect(help).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(popover).toHaveCount(0)
    })

    test('« Flag posé » : un compteur refusé, le geste dit, un flag du GDD posé, puis la définition', async ({ page, request }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await page.route('**/api/v1/mechanics/flags*', (route) =>
        route.fulfill({
          json: {
            total: 2,
            flags: [
              {
                id: 'Flag_dette',
                label: 'Dette',
                type: 'int',
                semanticType: 'compteur',
                category: 'Event',
                description: '',
                defaultValue: '0',
                tags: [],
                isFavorite: false,
              },
              {
                id: 'Flag_barque_louee',
                label: 'Barque louée',
                type: 'bool',
                semanticType: 'bool',
                category: 'Event',
                description: '',
                defaultValue: 'false',
                tags: [],
                isFavorite: false,
              },
            ],
          },
        }),
      )
      await gotoSceneGraphAndWaitForDocument(page, id)
      await page.getByTestId('scene-view-bar').getByRole('button', { name: 'TECHNIQUE' }).click()
      const card = await showCardAtFullZoom(page, 'START')
      await card.getByRole('button', { name: /^POSE : / }).click()
      const popover = page.getByRole('dialog', { name: 'Mécaniques de la réplique' })
      const flag = popover.getByRole('combobox', { name: 'Flag posé' })
      await flag.fill('Flag_dette')
      await expect(popover.getByRole('alert')).toContainText('est un compteur, il faut ici un flag vrai ou faux')
      await capture(page, 'flag-pose-refus', popover)
      await flag.fill('flag_barque_louee')
      await flag.press('Enter')
      await expect(flag).toHaveValue('Flag_barque_louee')
      await expect(popover.getByTestId('line-mechanics-footer')).toHaveText('ENREGISTRÉ AU FIL DE LA SAISIE')
      await popover.getByRole('button', { name: 'Aide : Flag posé' }).click()
      await expect(popover.getByTestId('field-help')).toBeVisible()
      await capture(page, 'flag-pose-aide', popover)
    })

    test('raison d’une entrée d’Actions ▾ et nom des boutons, au clavier puis à la souris', async ({ page, request }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await gotoSceneGraphAndWaitForDocument(page, id)
      const name = page.getByTestId('icon-name')
      const reason = page.getByTestId('inactive-reason')

      // La première réplique est choisie à l'ouverture, une fois la scène vérifiée.
      await expect(page.locator('.react-flow__node.selected')).toHaveCount(1)
      await page.locator('.react-flow__pane').click({ position: { x: 12, y: 400 } })
      const undo = page.getByTestId('btn-undo')
      await undo.hover()
      await expect(name).toHaveText('Annuler CTRL+Z')
      await expect(undo).not.toHaveAttribute('title')
      // Le fond du graphe : ailleurs, la souris peut s'arrêter sur un « Pourquoi ? » inactif, qui dit aussi sa raison.
      await page.locator('.react-flow__pane').hover({ position: { x: 12, y: 400 } })
      await expect(name).toHaveCount(0)

      const actions = page.getByTestId('btn-actions-dropdown')
      await actions.focus()
      await page.keyboard.press('Enter')
      const generate = page.getByRole('menuitem', { name: 'Générer nœud' })
      await expect(page.getByRole('menuitem').first()).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(generate).toBeFocused()
      await expect(reason).toHaveText("Sélectionner d'abord une réplique.")
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menu')).toBeVisible()
      await capture(page, 'actions-raison', page.locator('body'))
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      await expect(actions).toBeFocused()

      await actions.click()
      await generate.hover()
      await expect(reason).toHaveText("Sélectionner d'abord une réplique.")
      // `force` : Playwright attendrait que l'entrée soit active.
      await generate.click({ force: true })
      await expect(page.getByRole('menu')).toBeVisible()
      await expect(reason).toBeVisible()
    })

    test('export refusé : « aller à » depuis Santé dans le Script, puis depuis Actions dans le Graphe', async ({
      page,
      request,
    }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, REFUSED_SCENE)
      await gotoSceneGraphAndWaitForDocument(page, id)
      await page.keyboard.press('Alt+1')
      await expect(page.getByTestId('script-view')).toBeVisible({ timeout: E2E_MS.ui })

      await page.getByTestId('scene-health-button').click()
      const health = page.getByRole('dialog', { name: 'Santé de la scène' })
      await health.getByTestId('scene-health-export-check').click()
      const inHealth = health.getByTestId('scene-health-export-error-item')
      await expect(inHealth).toContainText(TOO_MANY, { timeout: E2E_MS.ui })
      await expect(inHealth).toContainText('La rive nord')
      await capture(page, 'sante-export', health)
      await inHealth.getByRole('button', { name: /^aller à/ }).click()
      await expect(page.locator('[data-block="node-rive"]')).toBeInViewport({ timeout: E2E_MS.ui })
      await expect(page).not.toHaveURL(/vue=graphe/)

      // « aller à » fait encore défiler le Script, ce qui referme le menu.
      await expect(async () => {
        await page.getByTestId('btn-actions-dropdown').click()
        await page.getByTestId('btn-export-unity').click({ timeout: E2E_MS.tiny })
      }).toPass({ timeout: E2E_MS.ui })
      const panel = page.getByTestId('schema-validation-panel')
      await expect(panel.getByTestId('schema-error-item')).toContainText(TOO_MANY, { timeout: E2E_MS.ui })
      await expect(panel).not.toContainText(/too long|choices|nodes/)
      await panel.getByTestId('schema-close-btn').click()

      await page.keyboard.press('Alt+2')
      await expect(page.getByTestId('graph-canvas')).toBeVisible()
      await page.getByTestId('btn-actions-dropdown').click()
      await page.getByTestId('btn-export-unity').click()
      await panel.getByRole('button', { name: /^aller à/ }).click({ timeout: E2E_MS.ui })
      await expect(page.locator('.react-flow__node[data-id="node-rive"]')).toBeInViewport({ timeout: E2E_MS.ui })
    })

    test('pannes : aperçu du contexte, estimation d’un lot et dossier des scènes, puis « Réessayer »', async ({
      page,
      request,
    }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await gotoSceneGraphAndWaitForDocument(page, id)

      const cut = (route: Route) => route.abort('connectionrefused')
      await page.route(`${GRAPH_API}/prompt-preview*`, cut)
      await page.getByTestId('scene-context-count').click()
      const drawer = page.getByRole('dialog', { name: 'Contexte de génération' })
      const failure = drawer.getByRole('alert').filter({ hasText: 'Aperçu indisponible' })
      await expect(failure).toContainText('Aperçu indisponible : serveur injoignable.', { timeout: E2E_MS.ui })
      await capture(page, 'apercu-panne', drawer)
      await page.unroute(`${GRAPH_API}/prompt-preview*`, cut)
      await failure.getByRole('button', { name: 'Réessayer' }).click()
      await expect(drawer.getByTestId('context-drawer-total')).toBeVisible({ timeout: E2E_MS.graphLoad })
      await expect(failure).toHaveCount(0)

      const help = drawer.getByRole('button', { name: /^Aide : Budget/ })
      await help.click()
      await expect(drawer.getByTestId('field-help')).toContainText('AUTO : 40 000 tokens')
      await page.keyboard.press('Escape')
      await expect(drawer.getByTestId('field-help')).toHaveCount(0)
      await expect(drawer).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(drawer).toHaveCount(0)

      const refuse = (route: Route) =>
        route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'SCENES_FOLDER_UNAVAILABLE',
              message: "Le serveur n'accède plus au dossier des scènes. Si l'erreur revient, prévenir l'administrateur.",
              details: {},
              request_id: 'e2e',
            },
          }),
        })
      const exportRoute = '**/api/v1/dialogues/*/preview-export'
      await page.route(exportRoute, refuse)
      await page.getByTestId('btn-actions-dropdown').click()
      await page.getByTestId('btn-export-unity').click()
      const exportFailure = page.getByTestId('schema-failure')
      await expect(exportFailure).toContainText("Export impossible : le serveur n'accède plus au dossier des scènes.", {
        timeout: E2E_MS.ui,
      })
      await page.unroute(exportRoute, refuse)
      await exportFailure.getByRole('button', { name: 'Réessayer' }).click()
      await expect(exportFailure).toHaveCount(0, { timeout: E2E_MS.ui })
    })

    test('estimation d’un lot en panne : la cause, « Réessayer », puis le coût', async ({ page, request }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await gotoSceneGraphAndWaitForDocument(page, id)
      // L'app relance aussi l'estimation seule : la panne dure jusqu'au clic, sinon elle guérit avant lui.
      await page.evaluate(() =>
        document.addEventListener('click', () => document.documentElement.setAttribute('data-e2e-clicked', ''), { capture: true, once: true }),
      )
      await page.route(`${GRAPH_API}/scene-lots/preview*`, async (route) => {
        const clicked = await page.locator('html[data-e2e-clicked]').count()
        return clicked > 0 ? route.fallback() : route.abort('connectionrefused')
      })
      await page.keyboard.press('Control+Shift+Enter')
      const drawer = page.getByTestId('scene-lot-drawer')
      const failure = drawer.getByRole('alert').filter({ hasText: 'Estimation' })
      await expect(failure).toContainText('serveur injoignable.', { timeout: E2E_MS.ui })
      await capture(page, 'lot-panne', drawer)
      await failure.getByRole('button', { name: 'Réessayer' }).click()
      await expect(drawer.getByTestId('lot-estimate-cost')).toBeVisible({ timeout: E2E_MS.graphLoad })
    })
  })

  test.describe('à 375 px, au doigt', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, actionTimeout: E2E_MS.action })

    test('raison au toucher, « ? » de 44 px, rien ne déborde', async ({ page, request }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
      await expect(page.getByRole('article', { name: /^Réplique/ }).first()).toBeVisible({ timeout: E2E_MS.documentLoad })

      await page.getByTestId('btn-actions-dropdown').tap()
      await page.getByRole('menuitem', { name: 'Nouveau nœud' }).tap({ force: true })
      await expect(page.getByTestId('inactive-reason')).toHaveText(
        'Le graphe se lit seulement sur téléphone. Écrire depuis le Script.',
      )
      await expect(page.getByRole('menu')).toBeVisible()
      expect(await noOverflow(page)).toBe(true)
      await capture(page, 'telephone-raison', page.locator('body'))
      await expect(page.getByTestId('icon-name')).toHaveCount(0)
      await page.getByTestId('btn-actions-dropdown').tap()

      await page.getByRole('button', { name: 'Ajouter une mécanique' }).first().tap()
      const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
      const help = popover.getByRole('button', { name: 'Aide : Respect' })
      const target = (await help.boundingBox())!
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44)
      await help.tap()
      await expect(popover.getByTestId('field-help')).toContainText("Confiance du PJ possédé envers l'Éthérée")
      expect(await noOverflow(page)).toBe(true)
      const box = (await popover.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(375)
      expect(await popover.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await capture(page, 'telephone-mecanique', page.locator('body'))
    })
  })

  test.describe('invité', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test('scène ouverte : ni export ni mécanique à écrire, rien ne pointe vers l’aide', async ({ page, request }, testInfo) => {
      id = uniqueE2EDocumentId('e2e-understand', testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SCENE)
      const opened = await request.put(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/guest-visibility`, {
        data: { visible: true },
      })
      expect(opened.ok(), await opened.text()).toBe(true)
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
      await expect(page.getByRole('article', { name: /^Réplique/ }).first()).toBeVisible({ timeout: E2E_MS.documentLoad })
      await expect(page.getByRole('button', { name: 'Ajouter une mécanique' })).toHaveCount(0)
      const actions = page.getByTestId('btn-actions-dropdown')
      if (await actions.count()) await actions.click()
      await expect(page.getByTestId('btn-export-unity')).toHaveCount(0)
      await expect(page.locator('a[href*="/aide"]')).toHaveCount(0)
    })
  })
})
