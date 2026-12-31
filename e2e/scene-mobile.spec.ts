/**
 * Story 20.18 lot A : la scène au téléphone (375 px, board `Mobile`) ; lot B : au doigt sur tablette
 * (768 px, `hasTouch`).
 *
 * - En-tête : ‹ « Toutes les scènes », titre, recherche et ⋯ « Plus d'actions », cibles de 44 px ;
 *   dessous, la fiche de scène en un bandeau de 44 px qui se déplie.
 * - Script : réponses de 44 px ; la réplique s'écrit dans le bloc (enregistrée au document).
 * - Emplacement à écrire : « Générer la suite » pleine largeur, l'estimation en euros visible
 *   dans le bouton AVANT tout appel, puis la génération (client factice, aucun appel LLM).
 * - Graphe : lecture seule (« GRAPHE · LECTURE AU TÉLÉPHONE »), ni glisser ni champ ni « + Réponse ».
 *
 * - Tablette au doigt : toucher ouvre le champ, « Terminé » (44 px) le ferme, le texte est relu par
 *   GET ; un appui long sur le texte rendu de la carte n'ouvre pas le menu du nœud.
 *
 * - Tablette : barre de vue, rail de Jouer et barre d'état à 44 px, dans la fenêtre, sans se recouvrir.
 *
 * L'estimation est servie par une route factice : sans clé (`OPENAI_API_KEY=`), le serveur répond
 * avec ses propres chiffres, que la spec n'a pas à connaître.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { completeEvent, mockWriteSlotJobs, singleNodeResult } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const PREFIX = 'e2e-scene-mobile'
const TOUCH = 44
const GENERATED_ID = 'node-mobile-e2e'
const GENERATED_LINE = 'Grish repose son marteau. « Montre-moi ça. »'
const WRITTEN_LINE = '*Il lève les yeux.* Encore toi, au téléphone.'

const FIXTURE_DOC = {
  schemaVersion: '1.1.0',
  title: 'Forgeron mobile',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Ah. Une présence.',
      choices: [{ choiceId: 'c-ask', text: 'Répare ma lame.' }],
    },
  ],
}

async function readNodes(request: APIRequestContext, id: string) {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  expect(res.ok()).toBe(true)
  return ((await res.json()) as { document: { nodes: Array<Record<string, unknown>> } }).document.nodes
}

test.describe('Scène au téléphone (story 20.18 lot A)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('écrire dans le Script, estimation en € avant « Générer la suite », graphe en lecture', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId(PREFIX, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, FIXTURE_DOC)

    let estimates = 0
    await page.route('**/api/v1/unity-dialogues/graph/estimate-cost', async (route) => {
      estimates += 1
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          prompt_tokens: 12_000,
          completion_tokens: 500,
          estimated_cost_usd: 0.05,
          estimated_cost_eur: 0.05,
          provider: 'openai',
          model_id: 'gpt-6.2-sol',
        }),
      })
    })
    const jobs = await mockWriteSlotJobs(page, {
      events: () => [
        completeEvent(singleNodeResult('START', { id: GENERATED_ID, speaker: 'Grish', line: GENERATED_LINE }, { choiceIndex: 0 })),
      ],
    })

    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique .* de Grish/ }).first()
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })

    // En-tête du board `Mobile` : ‹, titre, recherche, ⋯ ; toutes les cibles à 44 px.
    const header = page.getByTestId('scene-header')
    await expect(header).toHaveAttribute('data-phone', 'true')
    for (const target of [
      header.getByRole('link', { name: 'Toutes les scènes' }),
      header.getByTestId('scene-header-search'),
      header.getByRole('button', { name: "Plus d'actions" }),
    ]) {
      const box = await target.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }

    // Fiche repliée : un bandeau de 44 px, qui se déplie et se replie au toucher.
    const sheet = page.getByTestId('scene-sheet')
    const band = sheet.getByTestId('scene-sheet-phone-band')
    await expect(band).toContainText('Grish · PJ à préciser · lieu à préciser')
    expect((await band.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    expect((await sheet.boundingBox())?.height ?? 0).toBeLessThan(TOUCH + 4)
    await band.tap()
    await expect(sheet.getByRole('button', { name: 'fiche de scène' })).toBeVisible()
    await sheet.getByRole('button', { name: /replier la fiche/ }).tap()
    await expect(band).toBeVisible()

    // Réponses et « + Réponse » : 44 px.
    for (const button of await opening.getByRole('button', { name: /^Suivre la réponse \d\d$/ }).all()) {
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }
    expect((await opening.getByTestId('script-add-choice').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)

    // Écrire la réplique dans le bloc : enregistrée au document, sans bouton.
    await opening.getByTestId('dialogue-line-read').click()
    const field = opening.getByRole('textbox').first()
    await expect(field).toBeFocused()
    await field.fill(WRITTEN_LINE)
    await field.press('Escape')
    await expect
      .poll(async () => (await readNodes(request, id)).find((node) => node.id === 'START')?.line, {
        timeout: E2E_MS.savePut,
      })
      .toBe(WRITTEN_LINE)

    // Emplacement : l'estimation en euros se lit dans le bouton avant tout appel de génération.
    const slot = page.getByRole('region', { name: 'Suite à écrire' })
    await expect(slot.getByText('SUITE DE LA RÉPONSE 01 — À ÉCRIRE')).toBeVisible()
    const generate = slot.getByTestId('write-slot-generate')
    await expect(generate.getByTestId('write-slot-estimate')).toHaveText(/≈ 12.500 TOKENS · ≈ 0,05.€/, {
      timeout: E2E_MS.ui,
    })
    expect(estimates).toBeGreaterThan(0)
    expect(jobs.requests).toHaveLength(0)
    await expect(generate).not.toContainText('CTRL+↵')
    const slotBox = await slot.boundingBox()
    const generateBox = await generate.boundingBox()
    expect(generateBox?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    // Pleine largeur : le bouton occupe la largeur intérieure de l'emplacement.
    expect((generateBox?.width ?? 0) / (slotBox?.width ?? 1)).toBeGreaterThan(0.85)
    for (const testId of ['write-slot-instructions', 'write-slot-type']) {
      expect((await slot.getByTestId(testId).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    }

    await generate.click()
    // Le graphe masqué porte aussi la carte : on lit le bloc du Script.
    await expect(
      page.getByRole('article').getByTestId('dialogue-line-read').filter({ hasText: GENERATED_LINE }),
    ).toBeVisible({ timeout: E2E_MS.graphField })
    expect(jobs.requests).toHaveLength(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    // Barre d'état de 44 px : chaque bouton tient dans l'écran, « ? » compris.
    const footer = page.getByRole('contentinfo', { name: 'État de la scène' })
    expect((await footer.boundingBox())?.height ?? 0).toBe(TOUCH)
    for (const button of await footer.getByRole('button').all()) {
      const box = await button.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375)
    }

    // Graphe : en lecture, la barre d'état le dit ; aucune carte ne se glisse ni ne s'écrit.
    await page.getByRole('navigation', { name: 'Vue de la scène' }).getByRole('button', { name: 'GRAPHE' }).click()
    await expect(page).toHaveURL(/vue=graphe/)
    await expect(page.getByTestId('scene-graph-phone-notice')).toHaveText('GRAPHE · LECTURE AU TÉLÉPHONE')
    // La vue suit la dernière réplique lue : on prend la carte rendue, quelle qu'elle soit.
    const card = page.locator('.react-flow__node').first()
    await expect(card).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(page.locator('.react-flow__node.draggable')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Disposer/ })).toHaveCount(0)
    await page.getByTestId('btn-actions-dropdown').click()
    await expect(page.getByRole('menuitem', { name: 'Nouvelle réplique' })).toBeDisabled()
    await page.getByTestId('btn-actions-dropdown').click()
    await expect(page.getByRole('menuitem', { name: 'Nouvelle réplique' })).toHaveCount(0)
    await expect(page.getByTestId('text-card-add-choice')).toHaveCount(0)
    await card.getByTestId('text-card-header').click()
    await expect(page.locator('.react-flow textarea')).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)

    // Le document n'a reçu que la réplique écrite et la suite générée.
    await expect
      .poll(async () => (await readNodes(request, id)).map((node) => node.id).sort(), { timeout: E2E_MS.savePut })
      .toEqual(['START', GENERATED_ID])
  })
})

const TOUCH_LINE = '*Il repose le marteau.* Au doigt, cette fois.'
const TOUCH_CHOICE = 'Je reviendrai.'

/** Boutons, champs et cases visibles d'une barre ou du rail : taille, et bord hors de la fenêtre ou recouvert. */
async function targetDefects(page: Page, testId: string): Promise<string[]> {
  return page.getByTestId(testId).evaluate((root, minimum) => {
    const controls = [...root.querySelectorAll<HTMLElement>('button, select, input:not([hidden]), textarea')]
      .map((element) => ({
        name: element.getAttribute('aria-label') ?? element.textContent ?? '',
        // Une case se touche par son libellé.
        box: (element.matches('[type="checkbox"]') ? element.closest('label')! : element).getBoundingClientRect(),
      }))
    const defects: string[] = []
    controls.forEach(({ name, box }, index) => {
      // Onglets et lentille : 42 px dans un cadre de 1 px.
      if (box.height < minimum - 2) defects.push(`${name} : ${box.height} px de haut`)
      if (box.left < 0 || box.right > window.innerWidth) defects.push(`${name} : hors de la fenêtre`)
      for (const other of controls.slice(index + 1)) {
        const overlapX = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left)
        const overlapY = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top)
        if (overlapX > 0.5 && overlapY > 0.5) defects.push(`${name} recouvre ${other.name}`)
      }
    })
    return defects
  }, TOUCH)
}

test.describe('Scène au doigt sur tablette (story 20.18 lot B)', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true })

  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId(`${PREFIX}-touch`, testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('toucher ouvre le champ, « Terminé » le ferme ; appui long sur la carte : pas de menu', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId(`${PREFIX}-touch`, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, FIXTURE_DOC)

    // Script : la réplique s'ouvre au toucher, « Terminé » en sort, le document a le texte.
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    // `hasTouch` : pointeur grossier, la densité tactile et l'appui long sont actifs.
    expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true)
    const opening = page.getByRole('article', { name: /Réplique .* de Grish/ }).first()
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
    await opening.getByTestId('dialogue-line-read').tap()
    const field = opening.getByRole('textbox').first()
    await expect(field).toBeFocused()
    await field.fill(TOUCH_LINE)
    const done = opening.getByRole('button', { name: 'Terminé' })
    expect((await done.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH)
    await done.tap()
    await expect(opening.getByRole('textbox')).toHaveCount(0)
    await expect(opening.getByTestId('dialogue-line-read')).toContainText('Au doigt, cette fois.')
    await expect
      .poll(async () => (await readNodes(request, id)).find((node) => node.id === 'START')?.line, {
        timeout: E2E_MS.savePut,
      })
      .toBe(TOUCH_LINE)

    // Graphe : la réponse s'écrit au doigt dans la carte, même sortie.
    await page.getByRole('navigation', { name: 'Vue de la scène' }).getByRole('button', { name: 'GRAPHE' }).tap()
    await expect(page).toHaveURL(/vue=graphe/)
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.graphLoad })
    // L'ouverture du graphe zoome sur la carte : mesurée en route, elle n'est plus sous le doigt.
    const card = await showCardAtFullZoom(page, 'START')
    // Appui long (500 ms) sur le texte rendu : aucun menu du nœud.
    const choiceRead = card.getByTestId('dialogue-choice-read').first()
    const box = await choiceRead.boundingBox()
    expect(box).not.toBeNull()
    const cdp = await page.context().newCDPSession(page)
    const point = { x: box!.x + 12, y: box!.y + box!.height / 2 }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await page.waitForTimeout(800)
    expect(await choiceRead.boundingBox()).toEqual(box)
    // Le téléphone annule le toucher quand la sélection commence ; relâché ici, il compterait pour un tap.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect(page.getByRole('menu')).toHaveCount(0)

    await choiceRead.tap()
    const choiceField = card.getByRole('textbox')
    await expect(choiceField).toBeFocused({ timeout: E2E_MS.graphField })
    await choiceField.fill(TOUCH_CHOICE)
    await card.getByRole('button', { name: 'Terminé' }).tap()
    await expect(card.getByRole('textbox')).toHaveCount(0)
    await expect
      .poll(
        async () =>
          ((await readNodes(request, id)).find((node) => node.id === 'START')?.choices as Array<{ text: string }>)?.[0]?.text,
        { timeout: E2E_MS.savePut },
      )
      .toBe(TOUCH_CHOICE)
  })

  test('barres et rail de Jouer : cibles de 44 px, toutes dans la fenêtre, aucune ne se recouvre', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId(`${PREFIX}-touch`, testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      ...FIXTURE_DOC,
      nodes: [
        {
          ...FIXTURE_DOC.nodes[0],
          consequences: { flag: 'MetGrish' },
          choices: [
            { choiceId: 'c-ask', text: 'Répare ma lame.', test: 'Raison+Artisanat:12', traitRequirements: [{ trait: 'Empathique', minValue: 5 }] },
            { choiceId: 'c-leave', text: 'Je repasserai.' },
          ],
        },
      ],
    })

    for (const view of ['script', 'graphe', 'jouer']) {
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=${view}`)
      await expect(page.getByTestId('btn-undo')).toBeVisible({ timeout: E2E_MS.documentLoad })
      await expect(page.getByTestId('scene-health-button')).toBeVisible()
      await expect(page.getByTestId('scene-lot-entry')).toBeVisible()
      expect(await targetDefects(page, 'scene-view-bar'), `barre de vue, ${view}`).toEqual([])
      expect(await targetDefects(page, 'scene-status-bar'), `barre d'état, ${view}`).toEqual([])
    }
    await expect(page.getByTestId('play-rail').getByRole('spinbutton').first()).toBeVisible()
    expect(await targetDefects(page, 'play-rail'), 'rail de Jouer').toEqual([])
  })
})

const SHEET_DOC = {
  ...FIXTURE_DOC,
  scene: {
    npcs: [{ name: 'Grish', entryId: null }],
    pc: { name: 'Seigneuresse Uresaïr', entryId: null },
    place: { name: 'La forge', entryId: null },
    brief: 'Grish refuse de réparer la lame.',
    tones: ['tendu'],
    linkedEntries: [{ category: 'items', name: 'Lame ébréchée', mode: 'full', entryId: null }],
  },
  nodes: [FIXTURE_DOC.nodes[0], { id: 'N2', speaker: 'Grysh', line: 'Reviens demain.', choices: [] }],
}

for (const { name, width, height } of [
  { name: 'téléphone', width: 375, height: 812 },
  { name: 'tablette', width: 768, height: 1024 },
]) {
  test.describe(`Fiche de scène dépliée au doigt, ${name}`, () => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
    test.use({ viewport: { width, height }, hasTouch: true })

    test.afterEach(async ({ request }, testInfo) => {
      const id = uniqueE2EDocumentId(`${PREFIX}-sheet`, testInfo)
      await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    })

    test('cibles de 44 px, dans la fenêtre, sans se recouvrir ; le pli garde le focus', async ({ page, request }, testInfo) => {
      const id = uniqueE2EDocumentId(`${PREFIX}-sheet`, testInfo)
      await seedDocumentWithRetry(request, API_BASE, id, SHEET_DOC)
      await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
      const sheet = page.getByTestId('scene-sheet')
      const fold = sheet.locator('[aria-expanded="false"]').first()
      await expect(fold).toBeVisible({ timeout: E2E_MS.documentLoad })

      await fold.focus()
      await page.keyboard.press('Enter')
      const unfold = sheet.getByRole('button', { name: /replier la fiche/ })
      await expect(unfold).toBeFocused()
      expect(await targetDefects(page, 'scene-sheet')).toEqual([])

      await page.keyboard.press('Enter')
      await expect(fold).toBeFocused()
    })
  })
}
