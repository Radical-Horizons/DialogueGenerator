/**
 * Contraste (story 14.3, R3) : Élevé choisi dans Réglages › Apparence s'applique aussitôt, revient au
 * chargement avant le premier rendu et suit le système en direct ; les écrans principaux sont mesurés
 * en Nuit et en Papier, au contraste normal (textes ≥ 4,5:1, champs ≥ 3:1) et élevé (≥ 7:1, bords
 * ≥ 4,5:1), avec et sans ambiance ; en couleurs forcées, sélection, focus et liens restent visibles.
 * Aucun appel LLM. Captures dans `tmp/e2e-contrast/`.
 */
import path from 'node:path'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { contrastFindings, type ContrastThresholds } from './helpers/contrast'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const STORAGE_KEY = 'dialogueGenerator.appearance.v1'
const DEFAULT_APPEARANCE = {
  theme: 'nuit',
  contrast: 'systeme',
  fontSize: 19,
  measure: 72,
  density: 'confort',
  motion: 'reduire',
  ambiance: 'pleine',
}
const NORMAL: ContrastThresholds = { text: 4.5, field: 3, placeholder: 4.5 }
const HIGH: ContrastThresholds = { text: 7, field: 4.5, placeholder: 7, button: 4.5 }
const CAPTURES = path.join(process.cwd(), 'tmp', 'e2e-contrast')

const FIXTURE_DOC = {
  schemaVersion: '1.2.0',
  title: 'Contraste e2e',
  scene: {
    npcs: [{ name: 'Personnage A', entryId: null }],
    pc: { name: 'Personnage B', entryId: null },
    place: { name: 'Atelier', entryId: null },
    brief: 'Deux mains pour une fissure.',
    linkedEntries: [],
  },
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Personnage A',
      line: 'Je répare toute la caravane. *Il essuie ses mains.* Montrez-moi la pièce.',
      status: 'accepted',
      choices: [
        { choiceId: 'a', text: 'Voici la lame.', targetNode: 'node-b' },
        {
          choiceId: 'b',
          text: 'Devinez.',
          test: 'Raison+Diplomatie:10',
          testCriticalFailureNode: 'END',
          testFailureNode: 'node-c',
          testSuccessNode: 'node-d',
          testCriticalSuccessNode: 'END',
        },
        { choiceId: 'c', text: 'Je dois partir.', targetNode: 'END' },
        { choiceId: 'd', text: '', targetNode: 'END' },
      ],
    },
    {
      id: 'node-b',
      title: 'La lame',
      speaker: 'Personnage A',
      line: 'Belle pièce. *Il la soupèse.*',
      status: 'pending',
      choices: [{ choiceId: 'e', text: 'Gardez-la.', targetNode: 'END', traitRequirements: [{ trait: 'Empathique', minValue: 5 }] }],
    },
    { id: 'node-c', title: 'Refus', speaker: 'Personnage A', line: 'Non.', status: 'accepted', choices: [] },
    { id: 'node-d', title: 'Trouvé', speaker: 'Personnage A', line: 'Vous avez l’œil.', choices: [] },
    { id: 'node-e', title: 'Perdue', speaker: 'Personnage A', line: 'Personne ne passe ici.', choices: [] },
  ],
}

test.describe('Contraste', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let previousAppearance: unknown = undefined

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-contrast', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, FIXTURE_DOC)
    const res = await request.get(SETTINGS_URL)
    previousAppearance = res.ok() ? ((await res.json()) as Record<string, unknown>).appearance : undefined
    await request.put(SETTINGS_URL, { data: { appearance: DEFAULT_APPEARANCE } })
  })

  test.afterEach(async ({ request }) => {
    // Le compte admin local est celui du poste : il retrouve son apparence d'avant.
    await request.put(SETTINGS_URL, { data: { appearance: previousAppearance ?? DEFAULT_APPEARANCE } })
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Cleanup DELETE failed ${res.status()}: ${await res.text().catch(() => '')}`)
    }
  })

  const html = (page: Page) => page.locator('html')
  const savedContrast = async (request: APIRequestContext) =>
    ((await (await request.get(SETTINGS_URL)).json()) as { appearance?: { contrast?: string } }).appearance?.contrast
  const sceneUrl = (view: string) => `/scene?scene=${encodeURIComponent(fixtureId)}&vue=${view}`

  /** ENTRÉE ouvre la carte et son champ ; ÉCHAP ferme le champ, la carte reste sélectionnée. */
  const selectFirstCard = async (page: Page) => {
    const card = page.locator('.react-flow__node').first()
    await card.focus()
    await page.keyboard.press('Enter')
    await expect(card.getByRole('textbox').first()).toBeFocused({ timeout: E2E_MS.short })
    await page.keyboard.press('Escape')
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(1)
    await page.waitForTimeout(E2E_MS.viewSettle)
  }

  test('Élevé dans Réglages : appliqué aussitôt, enregistré au compte, posé au rechargement avant l’app', async ({ page, request }) => {
    await page.goto('/reglages?section=apparence')
    const row = page.getByRole('radiogroup', { name: 'Contraste' })
    await expect(row).toBeVisible({ timeout: E2E_MS.ui })
    await expect(row.getByRole('radio', { name: 'Suivre le système' })).toBeChecked()
    await expect(page.getByTestId('appearance-contrast-hint')).toHaveText('NORMAL EN CE MOMENT')
    const labelColor = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dg-text-label').trim())
    const normal = await labelColor()

    await row.getByRole('radio', { name: 'Élevé' }).click()
    await expect(html(page)).toHaveAttribute('data-contrast', 'eleve')
    expect(await labelColor()).not.toBe(normal)
    await expect(page.getByText(/ENREGISTRÉ · \d\d:\d\d/)).toBeVisible({ timeout: E2E_MS.ui })
    await expect.poll(() => savedContrast(request)).toBe('eleve')

    // Module de l'app coupé : seul le script d'`index.html` a pu poser l'attribut.
    await page.route('**/src/main.tsx*', (route) => route.abort())
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(html(page)).toHaveAttribute('data-contrast', 'eleve')
  })

  test('« Suivre le système » : première image selon le système, stockage illisible compris, puis bascule en direct', async ({ page, request }) => {
    await page.emulateMedia({ contrast: 'more' })
    await page.route('**/src/main.tsx*', (route) => route.abort())
    await page.goto('/reglages?section=apparence', { waitUntil: 'domcontentloaded' })
    for (const stored of [null, '{pas du json', JSON.stringify({ contrast: 'inconnu' })]) {
      await page.evaluate(
        ([key, value]) => (value === null ? localStorage.removeItem(key!) : localStorage.setItem(key!, value)),
        [STORAGE_KEY, stored],
      )
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(html(page), String(stored)).toHaveAttribute('data-contrast', 'eleve')
    }
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ contrast: 'normal' })), STORAGE_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(html(page)).toHaveAttribute('data-contrast', 'normal')
    await page.evaluate((key) => localStorage.removeItem(key), STORAGE_KEY)
    await page.unroute('**/src/main.tsx*')

    await page.reload()
    await expect(page.getByTestId('appearance-contrast-hint')).toHaveText('ÉLEVÉ EN CE MOMENT', { timeout: E2E_MS.ui })
    await page.emulateMedia({ contrast: 'no-preference' })
    await expect(html(page)).toHaveAttribute('data-contrast', 'normal')
    await expect(page.getByTestId('appearance-contrast-hint')).toHaveText('NORMAL EN CE MOMENT')

    await page.getByRole('radiogroup', { name: 'Contraste' }).getByRole('radio', { name: 'Normal' }).click()
    await page.emulateMedia({ contrast: 'more' })
    await expect(html(page)).toHaveAttribute('data-contrast', 'normal')
    // Enregistrement attendu : arrivé après `afterEach`, il laisserait « Normal » au compte du poste.
    await expect.poll(() => savedContrast(request)).toBe('normal')
  })

  for (const theme of ['nuit', 'papier'] as const) {
    for (const contrast of ['normal', 'eleve'] as const) {
      test(`écrans mesurés : ${theme}, ${contrast}`, async ({ page, request }) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const thresholds = contrast === 'eleve' ? HIGH : NORMAL
        for (const ambiance of ['pleine', 'aucune'] as const) {
          await request.put(SETTINGS_URL, { data: { appearance: { ...DEFAULT_APPEARANCE, theme, contrast, ambiance } } })
          const check = async (screen: string) => {
            await expect(html(page)).toHaveAttribute('data-contrast', contrast)
            await expect(html(page)).toHaveAttribute('data-theme', theme)
            await expect(html(page)).toHaveAttribute('data-ambiance', ambiance)
            const { measured, below, frames } = await contrastFindings(page, thresholds)
            expect(measured, `${screen} : rien de mesuré`).toBeGreaterThan(5)
            expect.soft(below, `${screen}, ambiance ${ambiance}`).toEqual([])
            await page.screenshot({ path: path.join(CAPTURES, `${theme}-${contrast}-${ambiance}-${screen}.png`) })
            return frames
          }

          await page.goto(sceneUrl('script'))
          await expect(page.getByRole('article').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
          await check('script')

          await page.goto(sceneUrl('graphe'))
          const header = page.getByTestId('text-card-header').first()
          await expect(header).toBeVisible({ timeout: E2E_MS.documentLoad })
          await page.waitForTimeout(E2E_MS.viewSettle)
          await check('graphe')
          await selectFirstCard(page)
          await check('graphe-carte')

          await page.goto(sceneUrl('jouer'))
          await expect(page.getByTestId('play-current')).toBeVisible({ timeout: E2E_MS.documentLoad })
          await page.keyboard.press('1')
          await expect(page.getByTestId('play-past-line')).toBeVisible()
          await check('jouer')

          await page.goto('/scene')
          await expect(page.getByTestId('scene-home-row').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
          // Case et listes y sont des champs transparents : sans leur cadre jugé, la mesure ne prouverait rien.
          expect(await check('accueil')).toEqual(
            expect.arrayContaining(['scene-home-item-checkbox', 'scene-home-collection', 'scene-home-character']),
          )

          await page.goto('/reglages?section=apparence')
          await expect(page.getByTestId('settings-appearance')).toBeVisible({ timeout: E2E_MS.ui })
          await check('reglages')

          await page.goto('/profils?section=templates')
          // Un template choisi : la mesure couvre aussi le détail, son statut et le bouton plein.
          await page.getByTestId('template-item').first().click({ timeout: E2E_MS.ui })
          await expect(page.getByTestId('template-detail')).toBeVisible()
          await check('templates')

          await page.goto('/aide#ajouter-les-reponses')
          await expect(page.getByTestId('help-guide')).toBeVisible({ timeout: E2E_MS.ui })
          await check('aide')
          await page.goto('/aide?q=issue')
          await expect(page.getByTestId('help-results')).toBeVisible({ timeout: E2E_MS.ui })
          await check('aide-recherche')
        }
      })
    }
  }

  test('Élevé : le mode Focus n’atténue plus aucun texte', async ({ page, request }) => {
    await request.put(SETTINGS_URL, { data: { appearance: { ...DEFAULT_APPEARANCE, contrast: 'eleve' } } })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(sceneUrl('script'))
    await expect(page.getByRole('article').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
    await page.keyboard.press('Control+Backslash')
    await expect(page.getByTestId('scene-focus-status')).toBeVisible()
    await expect(page.getByTestId('scene-header')).toHaveCSS('opacity', '1')
    expect((await contrastFindings(page, HIGH)).below).toEqual([])
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`couleurs forcées (${colorScheme}) : liens, sélection, focus et états visibles`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.emulateMedia({ forcedColors: 'active', colorScheme })
      await page.goto(sceneUrl('graphe'))
      const card = page.locator('.react-flow__node').first()
      await expect(card).toBeVisible({ timeout: E2E_MS.documentLoad })
      await page.waitForTimeout(E2E_MS.viewSettle)
      const system = await page.evaluate(() => {
        const probe = document.createElement('div')
        document.body.appendChild(probe)
        const read = (name: string) => {
          probe.style.color = name
          return getComputedStyle(probe).color
        }
        const colors = { canvas: read('Canvas'), text: read('CanvasText'), highlight: read('Highlight') }
        probe.remove()
        return colors
      })
      expect(system.canvas).not.toBe(system.text)

      const stroke = await page.locator('.react-flow__edge-path').first().evaluate((el) => getComputedStyle(el).stroke)
      expect([system.text, system.highlight]).toContain(stroke)

      await selectFirstCard(page)
      const selected = page.locator('.react-flow__node.selected')
      await expect(selected).toHaveCount(1)
      await expect(selected).toHaveCSS('outline-style', 'solid')
      await page.screenshot({ path: path.join(CAPTURES, `forced-${colorScheme}-graphe.png`) })

      await page.goto(sceneUrl('script'))
      await expect(page.getByRole('article').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
      await page.screenshot({ path: path.join(CAPTURES, `forced-${colorScheme}-script.png`) })

      await page.goto('/reglages?section=apparence')
      const checked = page.getByRole('radiogroup', { name: 'Contraste' }).getByRole('radio', { checked: true })
      await expect(checked).toBeVisible({ timeout: E2E_MS.ui })
      await expect(checked).toHaveCSS('outline-color', system.highlight)
      await checked.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(checked).toBeFocused()
      await expect(checked).toHaveCSS('outline-color', system.text)
      await expect(checked).toHaveCSS('outline-width', '3px')
      await page.screenshot({ path: path.join(CAPTURES, `forced-${colorScheme}-reglages.png`) })
    })
  }
})
