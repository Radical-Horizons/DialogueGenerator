/**
 * Aide (story 11.2), sur le **vrai serveur** et son client LLM factice : le guide « Premiers pas »
 * suivi étape par étape jusqu'au JSON Unity téléchargé, puis la page d'aide (retour, recherche,
 * téléphone, invité, thème) et les images des guides. `npm run test:e2e:scene -- e2e/scene-help.spec.ts`.
 *
 * Refaire les images des guides, une par thème : `HELP_CAPTURES_DIR=tmp/help-img npm run
 * test:e2e:scene -- e2e/scene-help.spec.ts -g images`, puis `python scripts/help_images.py tmp/help-img`.
 */
import { readFile } from 'node:fs/promises'
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import { openApp, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const CAPTURES_DIR = process.env.HELP_CAPTURES_DIR

const LINE = '*Il retient la barque du pied.* Trois pièces la traversée. Une de plus si vous tenez au silence.'
const FIRST_REPLY = 'Payer les quatre pièces.'
const SECOND_REPLY = 'Lui demander ce que cache le lac.'

/** Personnages, lieu et textes inventés : ce qui se voit sur les images des guides. */
const outcome = (nodeId: string, title: string, line: string, choices: string[]) => ({
  id: nodeId,
  title,
  speaker: 'LE PASSEUR',
  line,
  choices: choices.map((text, index) => ({ choiceId: `${nodeId}-${index + 1}`, text })),
})
const FERRYMAN_SCENE = {
  schemaVersion: '1.1.0',
  title: 'Le passeur du lac',
  scene: {
    npcs: [{ name: 'LE PASSEUR', entryId: null }],
    pc: { name: 'La voyageuse', entryId: null },
    place: { name: 'Le lac', entryId: null },
    linkedEntries: [],
    brief: 'Le passeur réclame une pièce de plus à qui parle pendant la traversée.',
    tones: [],
  },
  nodes: [
    {
      ...outcome('START', 'Ouverture', LINE, []),
      choices: [
        { choiceId: 'payer', text: FIRST_REPLY },
        {
          choiceId: 'lac',
          text: SECOND_REPLY,
          test: 'Intelligence+Artisanat:8',
          testCriticalFailureNode: 'PERCHE',
          testFailureNode: 'SILENCE',
          testSuccessNode: 'RIVE',
          testCriticalSuccessNode: 'CLOCHE',
        },
      ],
    },
    outcome('PERCHE', 'La perche', '*Il repousse la barque du quai.* Gardez vos pièces.', ['Le rappeler.']),
    outcome('SILENCE', 'Le silence', 'De l’eau. Montez ou restez.', ['Monter sans un mot.']),
    outcome('RIVE', 'La rive nord', '*Il baisse la voix.* Personne ne pêche au nord du lac. Les filets remontent coupés.', [
      'Demander qui coupe les filets.',
      'Monter dans la barque.',
    ]),
    outcome('CLOCHE', 'La cloche', 'Une cloche. Elle sonne quand la barque est trop chargée.', ['Demander qui la fait sonner.']),
  ],
}

interface Reply {
  id: string
  line?: string
  choices?: Array<Record<string, unknown> & { text?: string; targetNode?: string }>
}

async function replies(request: APIRequestContext, documentId: string): Promise<Reply[]> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(documentId)}`)
  if (!res.ok()) return []
  return ((await res.json()) as { document: { nodes: Reply[] } }).document.nodes
}

test.describe('Aide', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement : scripts/e2e-dummy-llm.cjs')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ actionTimeout: E2E_MS.control, viewport: { width: 1440, height: 900 } })

  let id = ''

  test.afterEach(async ({ request }) => {
    if (id) await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    id = ''
  })

  /** Image d'un guide : le même cadre dans les deux thèmes, `cut` px retirés en bas. */
  async function capture(page: Page, name: string, target: Locator, padding: number, cut = 0) {
    await expect(target).toBeVisible({ timeout: E2E_MS.ui })
    if (!CAPTURES_DIR) return
    await target.scrollIntoViewIfNeeded()
    await page.mouse.move(2, 2)
    const box = (await target.boundingBox())!
    const clip = { x: box.x - padding, y: box.y - padding, width: box.width + 2 * padding, height: box.height + 2 * padding - cut }
    for (const theme of ['nuit', 'papier']) {
      await page.evaluate((next) => document.documentElement.setAttribute('data-theme', next), theme)
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${CAPTURES_DIR}/${name}-${theme}.png`, clip })
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'nuit'))
  }

  test('« Premiers pas » suivi à la lettre : de l’Accueil au JSON Unity téléchargé', async ({ page, request }) => {
    test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy * 2)

    // Créer la scène
    await openApp(page)
    await page.getByTestId('scene-home').getByRole('button', { name: 'Nouvelle scène' }).click()
    await expect(page).toHaveURL(/\/scene\?scene=scene_[0-9a-f]{8}/, { timeout: E2E_MS.ui })
    id = new URL(page.url()).searchParams.get('scene')!

    // Remplir la fiche
    const sheet = page.getByRole('region', { name: 'Fiche de scène' })
    await sheet.getByRole('textbox', { name: 'Titre de la scène' }).fill('Le passeur du lac')
    await sheet.getByRole('button', { name: '+ Personnage' }).click()
    await sheet.getByPlaceholder('Nom du PNJ').fill('LE PASSEUR')
    await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await sheet.getByRole('combobox', { name: 'PJ' }).selectOption({ index: 1 })
    await sheet.getByPlaceholder('Où se passe la scène ?').fill('Le lac')
    await sheet.getByRole('textbox', { name: /Brief/i }).fill('Le passeur réclame une pièce de plus à qui parle pendant la traversée.')

    // Écrire la première réplique, sans IA
    await page.getByRole('button', { name: /^Écrire la première réplique/ }).click()
    await expect(page.locator('textarea:focus')).toBeVisible({ timeout: E2E_MS.ui })
    await page.keyboard.type(LINE)

    // Ajouter les réponses
    await page.getByRole('button', { name: '+ Réponse' }).click()
    await expect(page.locator('textarea:focus')).toHaveValue('')
    await page.keyboard.type(FIRST_REPLY)
    await page.getByRole('button', { name: '+ Réponse' }).click()
    await expect(page.locator('textarea:focus')).toHaveValue('')
    await page.keyboard.type(SECOND_REPLY)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await replies(request, id))[0]?.choices?.map((c) => c.text), { timeout: E2E_MS.ui }).toEqual([FIRST_REPLY, SECOND_REPLY])

    // Générer une suite
    await page.keyboard.press('Alt+1')
    const opening = page.getByRole('article', { name: /^Réplique/ }).first()
    await expect(opening).toContainText(SECOND_REPLY, { timeout: E2E_MS.ui })
    const slot = page.getByTestId('script-slot')
    await slot.getByTestId('write-slot-instructions').fill('Il compte les pièces sans les regarder.')
    await slot.getByRole('button', { name: /^Générer la suite/ }).click()
    const arrived = page.getByRole('article', { name: /^Réplique/ }).nth(1)
    await expect(arrived.getByRole('button', { name: /^Garder/ })).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(arrived.getByRole('button', { name: /^Variante/ })).toBeVisible()
    await expect(arrived.getByRole('button', { name: /^Rejeter/ })).toBeVisible()
    await arrived.getByRole('button', { name: /^Garder/ }).click()

    // Ajouter un test
    await page.keyboard.press('Alt+2')
    await expect(page.getByTestId('graph-canvas')).toBeVisible()
    const card = await showCardAtFullZoom(page, 'START')
    await card.getByRole('button', { name: 'Ajouter une mécanique' }).nth(1).click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await popover.getByRole('button', { name: 'Ajouter : Test' }).click()
    await popover.getByLabel('Caractéristique').fill('Intelligence')
    await popover.getByLabel('Compétence').fill('Artisanat')
    await popover.getByLabel('Difficulté').fill('8')
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)
    await expect(card).toContainText('4 ISSUES')
    await showCardAtFullZoom(page, 'START')
    await card.getByRole('button', { name: 'Écrire les 4 issues de la réponse 02' }).click()
    await card.getByTestId('card-write-slot').getByRole('button', { name: /^Générer les issues/ }).click()
    const outcomes = async () => {
      const choice = (await replies(request, id)).find((reply) => reply.id === 'START')?.choices?.[1]
      return ['testCriticalFailureNode', 'testFailureNode', 'testSuccessNode', 'testCriticalSuccessNode'].filter((key) => choice?.[key]).length
    }
    await expect.poll(outcomes, { timeout: E2E_TEST_TIMEOUT_MS.graphHeavy / 2 }).toBe(4)
    const outcomeIds = Object.entries((await replies(request, id)).find((reply) => reply.id === 'START')!.choices![1]!)
      .filter(([key]) => /^test.*Node$/.test(key))
      .map(([, target]) => target as string)
    expect(outcomeIds).toHaveLength(4)
    for (const outcomeId of outcomeIds) {
      const outcome = await showCardAtFullZoom(page, outcomeId)
      await outcome.getByRole('button', { name: /^Garder/ }).click()
      await expect(outcome.getByRole('button', { name: /^Garder/ })).toHaveCount(0)
    }

    // Jouer la scène
    await page.keyboard.press('Alt+3')
    const play = page.getByTestId('play-view')
    await expect(play).toBeVisible({ timeout: E2E_MS.ui })
    await expect(play).toContainText("SCORES DES TESTS D'ICI")
    await expect(play.getByLabel('Attribut Intelligence')).toHaveValue('0')
    await expect(play.getByLabel('Compétence Artisanat')).toHaveValue('0')
    await play.getByLabel('Attribut Intelligence').fill('5')
    await play.getByLabel('Compétence Artisanat').fill('4')
    await page.keyboard.press('Tab')
    await play.getByRole('button', { name: new RegExp(SECOND_REPLY) }).click()
    await expect(play).toContainText(/score 9 \(Intelligence 5 \+ Artisanat 4\)/i)
    await expect(play).toContainText(/Forcer l'issue/i)
    await page.getByRole('button', { name: /^Rejouer depuis le début/ }).click()
    await page.keyboard.press('Digit1')
    await expect(page.getByTestId('play-trace-entry')).toHaveCount(2)
    await page.keyboard.press('r')
    await expect(page.getByTestId('play-trace-entry')).toHaveCount(1)

    // Exporter en JSON Unity, sans changer de vue
    await page.getByTestId('btn-actions-dropdown').click()
    await page.getByRole('menuitem', { name: /^Export Unity/ }).or(page.getByTestId('btn-export-unity')).first().click()
    const banner = page.getByTestId('export-download-banner')
    await expect(banner).toBeVisible({ timeout: E2E_MS.graphField })
    const downloading = page.waitForEvent('download', { timeout: E2E_MS.graphField })
    await banner.getByRole('button', { name: 'Télécharger' }).click()
    const exported = JSON.parse(await readFile(await (await downloading).path(), 'utf-8')) as { nodes: Reply[] }
    expect(exported.nodes).toHaveLength(6)
    const start = exported.nodes.find((reply) => reply.id === 'START')!
    expect(start.line).toBe(LINE)
    expect(start.choices?.map((choice) => choice.text)).toEqual([FIRST_REPLY, SECOND_REPLY])
    expect(start.choices?.[1]).toMatchObject({ test: 'Intelligence+Artisanat:8' })
  })

  test('« Premiers pas », avec l’IA : ALT+N, première réplique générée au clic puis par CTRL+↵, gardée', async ({ page, request }) => {
    await openApp(page)
    for (const launch of ['click', 'keyboard'] as const) {
      await page.goto('/scene')
      await expect(page.getByTestId('scene-home').getByRole('button', { name: 'Nouvelle scène' })).toBeVisible({ timeout: E2E_MS.ui })
      await page.keyboard.press('Alt+n')
      await expect(page).toHaveURL(/\/scene\?scene=scene_[0-9a-f]{8}/, { timeout: E2E_MS.ui })
      id = new URL(page.url()).searchParams.get('scene')!
      const consigne = page.getByRole('textbox', { name: /Consigne/i })
      const generate = page.getByRole('button', { name: /^Générer la première réplique/ })
      await expect(generate).toBeVisible({ timeout: E2E_MS.ui })
      await expect(generate).toContainText('CTRL+↵')
      if (launch === 'click') await generate.click()
      else {
        await consigne.fill('Il salue la voyageuse.')
        await page.keyboard.press('Control+Enter')
      }
      // Pas « Garder ce qui est écrit », présent pendant la génération.
      const keep = page.getByRole('button', { name: /^Garder(?! ce)/ })
      await expect(keep).toBeVisible({ timeout: E2E_MS.documentLoad })
      await keep.click()
      await expect(keep).toHaveCount(0)
      await expect.poll(async () => (await replies(request, id))[0]?.line?.length ?? 0, { timeout: E2E_MS.ui }).toBeGreaterThan(0)
      if (launch === 'click') await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    }
  })

  test('images des guides : la même scène inventée, toutes issues écrites', async ({ page, request }, testInfo) => {
    id = uniqueE2EDocumentId('e2e-help-images', testInfo)
    const [start, ...outcomes] = FERRYMAN_SCENE.nodes
    const untested = { ...start, choices: start.choices.map(({ choiceId, text }) => ({ choiceId, text })) }
    await seedDocumentWithRetry(request, API_BASE, id, { ...FERRYMAN_SCENE, nodes: [untested] })
    await page.goto(`/scene?scene=${id}&vue=script`)
    const opening = page.getByRole('article', { name: /^Réplique/ }).first()
    await expect(opening).toContainText(SECOND_REPLY, { timeout: E2E_MS.documentLoad })
    await page.waitForTimeout(1500)
    await capture(page, 'reponses', opening, 12, 24)
    await capture(page, 'emplacement', page.getByTestId('script-slot'), 12)

    await seedDocumentWithRetry(request, API_BASE, id, { ...FERRYMAN_SCENE, nodes: [start, ...outcomes] })
    await page.goto(`/scene?scene=${id}&vue=graphe`)
    await capture(page, 'issues-test', await showCardAtFullZoom(page, 'START'), 6)

    await page.setViewportSize({ width: 880, height: 900 })
    await page.keyboard.press('Alt+3')
    const play = page.getByTestId('play-view')
    await play.getByLabel('Attribut Intelligence').fill('5')
    await play.getByLabel('Compétence Artisanat').fill('4')
    await page.keyboard.press('Tab')
    await play.getByRole('button', { name: new RegExp(SECOND_REPLY) }).click()
    await expect(play).toContainText('Personne ne pêche')
    await page.waitForTimeout(800)
    await capture(page, 'jouer-test', play, 0, 45)
  })

  /** Page entière, pour la comparer au board `Aide`. */
  async function proof(page: Page, name: string) {
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/pages/${name}.png` })
  }

  test('limite citée par les guides : huit réponses par réplique', async ({ page, request }, testInfo) => {
    id = uniqueE2EDocumentId('e2e-help-max', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, FERRYMAN_SCENE)
    await page.goto(`/scene?scene=${id}&vue=graphe`)
    const card = await showCardAtFullZoom(page, 'START')
    for (let count = 3; count <= 8; count += 1) {
      await card.getByRole('button', { name: '+ Réponse' }).click()
      await expect(card.getByTestId('text-card-choice')).toHaveCount(count)
      await page.keyboard.type(`Réponse ${count}.`)
      await page.keyboard.press('Escape')
    }
    await expect(card.getByRole('button', { name: '+ Réponse' })).toHaveCount(0)
  })

  test('de la vue Graphe à l’aide et retour, guides lus et page rechargée', async ({ page, request }, testInfo) => {
    id = uniqueE2EDocumentId('e2e-help-return', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, FERRYMAN_SCENE)
    await page.goto(`/scene?scene=${id}&vue=graphe`)
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.documentLoad })
    await page.getByTestId('scene-binder-help').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Premiers pas' })).toBeVisible({ timeout: E2E_MS.ui })
    await expect(page.getByTestId('help-return')).toContainText('Retour à la scène')
    await expect(page.getByTestId('help-return')).toContainText('Le passeur du lac · Graphe')
    await proof(page, 'guide-nuit')

    await page.getByTestId('help-nav-jouer').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Jouer une scène' })).toBeVisible()
    await page.getByTestId('help-nav-mecaniques').click()
    await page.reload()
    const image = page.getByRole('img', { name: /les quatre issues à droite de la réponse testée/ })
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveJSProperty('naturalWidth', 512, { timeout: E2E_MS.ui })
    await proof(page, 'mecaniques-nuit')
    await page.getByTestId('help-return').click()
    await expect(page).toHaveURL(new RegExp(`/scene\\?scene=${id}.*vue=graphe`))
    await expect(page.locator('.react-flow__node[data-id="START"]')).toBeVisible({ timeout: E2E_MS.documentLoad })
  })

  test('recherche : mots, accents, ENTRÉE, « précédent », puis question à l’IA sans envoi', async ({ page }) => {
    const sent: string[] = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/ai-conversations')) sent.push(new URL(r.url()).pathname)
    })
    await page.goto('/aide')
    await expect(page.getByTestId('help-return')).toContainText('Toutes les scènes', { timeout: E2E_MS.ui })
    const field = page.getByTestId('help-search')
    const titles = () => page.getByTestId('help-result').allTextContents()
    await field.fill('r')
    await expect(page.getByTestId('help-guide')).toBeVisible()
    await field.fill('réponse')
    await expect(page.getByTestId('help-results')).toBeVisible()
    const accented = await titles()
    for (const same of ['reponse', 'RÉPONSE']) {
      await field.fill(same)
      await expect.poll(titles).toEqual(accented)
    }
    await field.fill('test issue')
    await expect(page.getByTestId('help-count')).toHaveText(/^\d+ RÉSULTATS$/)
    const first = page.getByTestId('help-result').first()
    const target = new URL((await first.getAttribute('href'))!, page.url())
    await proof(page, 'recherche-nuit')
    await field.press('Enter')
    await expect(page).toHaveURL(target.href)
    await expect(page.getByTestId(`help-section-${decodeURIComponent(target.hash.slice(1))}`)).toHaveAttribute('aria-current', 'location')
    await page.goBack()
    await expect(field).toHaveValue('test issue')
    await expect(page.getByTestId('help-results')).toBeVisible()

    await field.fill('doublage')
    await expect(page.getByTestId('help-no-result')).toContainText('Aucun résultat pour « doublage ».')
    await proof(page, 'vide-nuit')
    await page.getByTestId('help-ask').click()
    await expect(page.getByRole('textbox', { name: /question/i })).toHaveValue('doublage', { timeout: E2E_MS.ui })
    await page.waitForTimeout(1000)
    await proof(page, 'demander-nuit')
    expect(sent.filter((path) => !/\/(preview|estimate)$/.test(path))).toEqual([])
  })

  test('thème Papier : les images suivent, sans changer de guide', async ({ page }) => {
    await page.goto('/aide?guide=jouer#tests-et-issues')
    const image = page.getByRole('img', { name: /issue d'un test/ })
    await expect(image).toHaveAttribute('src', /jouer-test-nuit/, { timeout: E2E_MS.ui })
    // Le thème va au compte : enregistrement attendu, Nuit rendue même si le test échoue.
    const chooseTheme = async (label: 'Papier' | 'Nuit') => {
      await page.goto('/reglages?section=apparence')
      const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/users/me/settings/interface') && r.ok())
      await page.getByText(label, { exact: true }).first().click()
      await saved
    }
    try {
      await chooseTheme('Papier')
      await page.goto('/aide?guide=jouer#tests-et-issues')
      await expect(image).toHaveAttribute('src', /jouer-test-papier/, { timeout: E2E_MS.ui })
      await image.scrollIntoViewIfNeeded()
      await page.waitForTimeout(500)
      await proof(page, 'jouer-papier')
      await page.goto('/aide')
      await expect(page.getByTestId('help-guide')).toBeVisible()
      await proof(page, 'guide-papier')
      await page.goto('/aide?q=issue')
      await expect(page.getByTestId('help-results')).toBeVisible()
      await proof(page, 'recherche-papier')
    } finally {
      await chooseTheme('Nuit')
    }
  })

  test.describe('à 375 px, au doigt', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

    test('accès, champ visible, cibles de 44 px, aucun débordement, pas de question à l’IA', async ({ page }) => {
      await openApp(page)
      await page.getByRole('button', { name: /classeur|Plus d'actions/i }).first().click()
      await page.getByRole('link', { name: 'Aide', exact: true }).click()
      const field = page.getByTestId('help-search')
      await expect(field).toBeInViewport({ timeout: E2E_MS.ui })
      expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect((await page.getByTestId('help-return').boundingBox())!.height).toBeGreaterThanOrEqual(44)
      const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      await proof(page, 'telephone')
      for (const guide of ['premiers-pas', 'mecaniques', 'jouer', 'reglages-et-profils', 'ecrire-et-generer']) {
        await page.goto(`/aide?guide=${guide}`)
        await expect(page.getByTestId('help-guide')).toBeVisible({ timeout: E2E_MS.ui })
        expect(await noOverflow(), guide).toBe(true)
      }
      await field.fill('issue')
      await expect(page.getByTestId('help-result').first()).toBeVisible()
      expect(await noOverflow()).toBe(true)
      await proof(page, 'telephone-recherche')
      await field.fill('doublage')
      await expect(page.getByTestId('help-no-result')).toBeVisible()
      await expect(page.getByTestId('help-ask')).toHaveCount(0)
    })
  })

  test.describe('invité', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test('lit et cherche, sans question à l’IA ni nouvelle scène', async ({ page }) => {
      await page.goto('/scene')
      await expect(page.getByTestId('scene-home-scroll')).toBeVisible({ timeout: E2E_MS.documentLoad })
      await expect(page.getByRole('button', { name: 'Nouvelle scène' })).toHaveCount(0)
      await page.getByTestId('scene-binder-help').click()
      await expect(page.getByTestId('help-guide')).toBeVisible({ timeout: E2E_MS.ui })
      await page.getByTestId('help-search').fill('doublage')
      await expect(page.getByTestId('help-no-result')).toBeVisible()
      await expect(page.getByTestId('help-ask')).toHaveCount(0)
    })
  })
})
