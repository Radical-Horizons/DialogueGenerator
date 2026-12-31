/**
 * Lecteur d'écran (story 14.4) : audit axe des écrans, tiroirs, menus et fenêtres ; clavier de chaque
 * fenêtre modale (focus dedans, TAB dedans, focus rendu) ; lien « Aller au contenu » ; Script lu par
 * ses titres. Aucun appel LLM.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'

import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { auditScreen } from './helpers/axe'
import { mockAsk } from './helpers/ask'
import { mockDiscussion } from './helpers/discussion'
import { createTemplateViaApi, deleteTemplateViaApi, openTemplatesSection, templateRow } from './helpers/templates'
import { listen } from './helpers/voice'
import { completeEvent, draftEvent, mockWriteSlotJobs, singleNodeResult } from './helpers/writeSlotJob'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const TITLE = 'Lecteur e2e'

const FIXTURE_DOC = {
  schemaVersion: '1.2.0',
  title: TITLE,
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
        { choiceId: 'd', text: 'Et vous ?' },
      ],
    },
    {
      id: 'node-b',
      title: 'La lame',
      speaker: 'Personnage A',
      line: 'Belle pièce. *Il la soupèse.*',
      status: 'pending',
      choices: [
        { choiceId: 'e', text: 'Gardez-la.', targetNode: 'END', traitRequirements: [{ trait: 'Empathique', minValue: 5 }] },
        { choiceId: 'f', text: '' },
      ],
    },
    { id: 'node-c', speaker: 'Personnage A', line: 'Non.', status: 'accepted', choices: [] },
    { id: 'node-d', title: '', speaker: 'Personnage A', line: '', choices: [] },
  ],
}

let id = ''
const sceneUrl = (view: string) => `/scene?scene=${encodeURIComponent(id)}&vue=${view}`

const activeInfo = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (!active || active === document.body) return 'page'
    return (active.getAttribute('aria-label') || active.textContent || active.tagName).replace(/\s+/g, ' ').trim()
  })

async function openScript(page: Page) {
  await page.goto(sceneUrl('script'))
  await expect(page.getByRole('article').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
}

async function openGraph(page: Page) {
  await page.goto(sceneUrl('graphe'))
  await expect(page.getByTestId('text-card-header').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
  await page.waitForTimeout(E2E_MS.viewSettle)
}

async function openPage(page: Page, url: string, ready: (page: Page) => Locator) {
  await page.goto(url)
  await expect(ready(page).first()).toBeVisible({ timeout: E2E_MS.documentLoad })
}

test.beforeEach(async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  id = uniqueE2EDocumentId('e2e-scene-a11y', testInfo)
  await seedDocumentWithRetry(request, API_BASE, id, FIXTURE_DOC)
})

test.afterEach(async ({ request }) => {
  const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  if (!res.ok() && res.status() !== 404) throw new Error(`Cleanup DELETE failed ${res.status()}`)
})

test.describe('Audit des écrans', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  test('scène : Accueil, Script, Graphe, Jouer', async ({ page }) => {
    await openPage(page, '/scene', (p) => p.getByTestId('scene-home-row'))
    await auditScreen(page, 'accueil')
    await openScript(page)
    await auditScreen(page, 'script')
    await openGraph(page)
    await auditScreen(page, 'graphe')
    await page.keyboard.press('l')
    await auditScreen(page, 'graphe, lentille Technique')
    await openPage(page, sceneUrl('jouer'), (p) => p.getByTestId('play-current'))
    await page.keyboard.press('1')
    await expect(page.getByTestId('play-past-line')).toBeVisible()
    await auditScreen(page, 'jouer')
  })

  // Le mode Focus atténue exprès l'en-tête et les autres répliques ; le contraste élevé supprime cette atténuation.
  test('mode Focus, contraste élevé', async ({ page, request }) => {
    const { appearance } = (await (await request.get(SETTINGS_URL)).json()) as { appearance?: Record<string, unknown> }
    try {
      // Le choix du compte l'emporte sur le système : le poste peut en avoir gardé un.
      await request.put(SETTINGS_URL, { data: { appearance: { ...appearance, contrast: 'eleve' } } })
      await openScript(page)
      await expect(page.locator('html')).toHaveAttribute('data-contrast', 'eleve')
      await page.keyboard.press('Control+\\')
      await expect(page.getByTestId('scene-focus-status')).toBeVisible()
      await page.waitForTimeout(E2E_MS.viewSettle)
      await auditScreen(page, 'mode Focus, contraste élevé')
    } finally {
      await request.put(SETTINGS_URL, { data: { appearance: appearance ?? { contrast: 'systeme' } } })
    }
  })

  test('Fiches, Réglages, Profils, Usage, Aide, administration, connexion', async ({ page }) => {
    const title = (p: Page) => p.locator('h1')
    const screens = [
      '/fiches',
      ...['apparence', 'modeles', 'notion', 'raccourcis', 'compte', 'sauvegardes', 'generation'].map((s) => `/reglages?section=${s}`),
      ...['voix', 'templates'].map((s) => `/profils?section=${s}`),
      '/usage',
      '/aide',
      '/aide?q=issue',
      ...['users', 'llm-models', 'audit-logs'].map((tab) => `/admin?tab=${tab}`),
      '/login',
    ]
    for (const url of screens) {
      await page.goto(url)
      await expect(title(page).first()).toBeAttached({ timeout: E2E_MS.documentLoad })
      await page.waitForLoadState('networkidle')
      await auditScreen(page, url)
    }
  })

  test('tiroirs, menus et popovers d’une scène', async ({ page }) => {
    const status = page.getByRole('contentinfo')
    const opened: [string, (page: Page) => Promise<unknown>, () => Locator][] = [
      ['tiroir Contexte', (p) => p.getByTestId('scene-context-count').click(), () => page.getByRole('dialog')],
      ['Santé', () => page.getByTestId('scene-health-button').click(), () => page.getByRole('dialog')],
      ['tiroir Lot', (p) => p.keyboard.press('Control+Shift+Enter'), () => page.getByRole('dialog')],
      ['palette', (p) => p.keyboard.press('Control+k'), () => page.getByRole('dialog')],
      ['raccourcis', (p) => p.keyboard.press('?'), () => page.getByRole('dialog')],
      ['modèle', () => status.getByRole('button', { name: /gpt|modèle/i }).first().click(), () => page.getByRole('dialog')],
      ['fiche de scène ▾', (p) => p.getByRole('button', { name: /fiche de scène/ }).click(), () => page.getByRole('menu')],
      ['Actions ▾', (p) => p.getByTestId('btn-actions-dropdown').click(), () => page.getByRole('menu')],
      ['mécaniques', (p) => p.getByRole('button', { name: /mécanique/i }).first().click(), () => page.getByRole('dialog')],
    ]
    opened.push([
      'tiroir Versions',
      async (p) => {
        await p.getByRole('button', { name: /fiche de scène/ }).click()
        await p.getByRole('menuitem', { name: 'Versions de la scène' }).click()
      },
      () => page.getByRole('dialog'),
    ])
    for (const [name, open, shown] of opened) {
      await openScript(page)
      await open(page)
      await expect(shown().first(), name).toBeVisible({ timeout: E2E_MS.ui })
      await page.waitForTimeout(E2E_MS.viewSettle)
      await auditScreen(page, name)
    }
    await mockAsk(page, { sources: [], answer: 'Aucune fiche.', cited: [], answerCostUsd: 0.002 })
    await openScript(page)
    await page.keyboard.press('Control+k')
    await page.getByTestId('scene-palette-input').fill('Que sait-on de la lame ?')
    await expect(page.getByRole('option', { name: /Demander au GDD/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toContainText('Que sait-on de la lame ?')
    await auditScreen(page, 'tiroir Demander')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await mockDiscussion(page, { dialogueId: id, generatedNodes: ['START'], outputLine: 'Je répare.', answer: 'Oui.', answerCostUsd: 0.004 })
    await openScript(page)
    await page.getByTestId('why-button').first().click()
    await expect(page.getByTestId('scene-discussion-drawer')).toBeVisible()
    await auditScreen(page, 'tiroir Pourquoi ?')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await openGraph(page)
    await page.getByTestId('text-card-header').first().click({ button: 'right' })
    await expect(page.getByRole('menu')).toBeVisible()
    await auditScreen(page, 'menu d’une carte')
    await openPage(page, '/scene', (p) => p.getByTestId('scene-home-row'))
    await page.getByRole('button', { name: /^Menu utilisateur/ }).click()
    await expect(page.getByRole('menuitem', { name: 'Déconnexion' })).toBeVisible()
    await auditScreen(page, 'menu de compte')
  })

  test.describe('téléphone', () => {
    test.use({ hasTouch: true })
    test('Accueil, Script, Graphe et Jouer', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await openPage(page, '/scene', (p) => p.locator('h1'))
      await page.waitForLoadState('networkidle')
      await auditScreen(page, 'accueil')
      await openScript(page)
      await auditScreen(page, 'script')
      await openGraph(page)
      await auditScreen(page, 'graphe')
      await openPage(page, sceneUrl('jouer'), (p) => p.getByTestId('play-current'))
      await auditScreen(page, 'jouer')
    })
  })

  test.describe('invité', () => {
    test.use({ storageState: { cookies: [], origins: [] } })
    test('Accueil et scène ouverte', async ({ page, request }) => {
      const visible = await request.put(`${API_BASE}/api/v1/dialogues/${encodeURIComponent(id)}/guest-visibility`, { data: { visible: true } })
      expect(visible.ok(), await visible.text()).toBe(true)
      await openPage(page, '/scene', (p) => p.locator('h1'))
      await page.waitForLoadState('networkidle')
      await auditScreen(page, 'accueil')
      await openScript(page)
      await auditScreen(page, 'script')
      await openGraph(page)
      await auditScreen(page, 'graphe')
    })
  })
})

/** Fenêtre ouverte : focus dedans, TAB et MAJ+TAB n'en sortent pas, audit ; ÉCHAP la ferme et rend le focus à `returned`. */
async function checkWindow(page: Page, name: string, dialog: Locator, returned: string | RegExp) {
  await expect(dialog, name).toBeVisible({ timeout: E2E_MS.ui })
  const inside = () => dialog.evaluate((element) => element.contains(document.activeElement))
  await expect.poll(inside, { message: `${name} : focus à l'ouverture` }).toBe(true)
  const stops = await dialog.evaluate(
    (element) => element.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]').length,
  )
  for (let step = 0; step <= Math.min(stops, 25); step++) {
    await page.keyboard.press('Tab')
    expect(await inside(), `${name} : TAB ${step + 1}`).toBe(true)
  }
  for (let step = 0; step <= Math.min(stops, 25); step++) {
    await page.keyboard.press('Shift+Tab')
    expect(await inside(), `${name} : MAJ+TAB ${step + 1}`).toBe(true)
  }
  await auditScreen(page, name)
  await page.keyboard.press('Escape')
  await expect(dialog, name).toBeHidden()
  await expect.poll(() => activeInfo(page), { message: `${name} : focus rendu` }).toMatch(returned)
}

test.describe('Fenêtres modales : clavier et audit', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.saveHeavy)
  const modal = (page: Page) => page.locator('[aria-modal="true"]').last()

  test('menu « Actions ▾ » du Graphe : le focus revient à la carte sélectionnée ; « Aller à une réplique » l’amène à la carte choisie', async ({ page }) => {
    await openGraph(page)
    await page.locator('.react-flow__node[data-id="node-b"]').getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    for (const entry of [/^Aller à une réplique/, /^Exporter en image/, "Aperçu de l'export", /^Filtres/, /^Renommer une mécanique/, /^Règles de contexte/]) {
      await page.getByTestId('btn-actions-dropdown').press('Enter')
      await page.getByRole('menuitem', { name: entry }).press('Enter')
      await checkWindow(page, String(entry), modal(page), /^La lame, Personnage A, 2 réponses$/)
    }

    // Depuis une carte focalisée, l'ouvreur existe encore : le focus suit quand même la carte choisie.
    await page.keyboard.press('Control+j')
    await modal(page).getByRole('combobox').fill('START')
    await modal(page).getByRole('option').first().waitFor()
    await page.keyboard.press('Enter')
    await expect.poll(() => activeInfo(page)).toMatch(/^Ouverture, Personnage A/)
  })

  test('menu « fiche de scène ▾ » du Script : le focus revient au bouton ou au titre', async ({ page }) => {
    await openScript(page)
    for (const entry of [
      'Flags de la scène',
      'Enregistrer comme template',
      'Appliquer un template…',
      'Métadonnées',
      'Partager',
      'Permissions',
    ]) {
      await page.getByRole('button', { name: /fiche de scène/ }).click()
      await page.getByRole('menuitem', { name: entry }).click()
      await checkWindow(page, entry, modal(page), /fiche de scène|Lecteur e2e/)
    }
  })

  test('mot de passe, vérification par lot, template, confirmation, aperçu Notion', async ({ page, request }) => {
    await openPage(page, '/scene', (p) => p.getByTestId('scene-home-row'))
    await page.getByRole('button', { name: /^Menu utilisateur/ }).click()
    await page.getByRole('menuitem', { name: 'Changer mon mot de passe' }).click()
    await checkWindow(page, 'mot de passe', modal(page), /^Menu utilisateur|^Scènes$/)

    await page.getByTestId('scene-home-search').fill(TITLE)
    await page.getByRole('checkbox', { name: `Sélectionner « ${TITLE} »` }).first().check()
    const validate = page.getByRole('group', { name: 'Scènes sélectionnées' }).getByRole('button', { name: "Vérifier l'export Unity" })
    await validate.click()
    await expect(modal(page)).toContainText("Vérifier l'export Unity : rapport")
    await checkWindow(page, 'vérification par lot', modal(page), /^Vérifier l'export Unity|^Scènes$/)

    const templateId = await createTemplateViaApi(request, `Template E2E a11y ${id}`)
    try {
      await openTemplatesSection(page)
      await templateRow(page, `Template E2E a11y ${id}`).getByRole('button', { name: /diter/ }).first().click()
      await checkWindow(page, 'éditeur de template', modal(page), /diter|Templates|Profils/)
      await templateRow(page, `Template E2E a11y ${id}`).getByRole('button', { name: /upprimer/ }).first().click()
      await checkWindow(page, 'confirmation', modal(page), /upprimer/)
    } finally {
      await deleteTemplateViaApi(request, templateId)
    }

    await page.route('**/api/v1/gdd-notion-sync/config', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      await route.fulfill({ response, json: { ...body, config: { ...body.config, token_configured: true } } })
    })
    await page.route('**/api/v1/gdd-notion-sync/preview-database-row', (route) =>
      route.fulfill({
        json: {
          ok: true,
          message: 'Première ligne lue.',
          category_file: 'personnages.json',
          notion_database_id: 'base-e2e',
          data_sources_count: 1,
          data_source_entries: [],
          query_total_rows: 1,
          first_page_id: 'page-e2e',
          property_keys_from_query_row: ['Nom'],
          property_keys_from_get_page: ['Nom'],
          mapped_record: { Nom: 'Personnage A' },
          compact_table: false,
        },
      }),
    )
    await openPage(page, '/reglages?section=notion', (p) => p.getByRole('button', { name: 'Tester 1 ligne' }))
    await page.getByRole('button', { name: 'Tester 1 ligne' }).first().click({ timeout: E2E_MS.ui })
    await expect(modal(page)).toContainText('Personnage A')
    await checkWindow(page, 'aperçu Notion', modal(page), /^Tester 1 ligne$/)
  })

  test('comparaison de deux répliques et comparaison d’options', async ({ page }) => {
    const jobs = await mockWriteSlotJobs(page, {
      progressive: true,
      hold: true,
      events: () => [draftEvent('Voici la lame.')],
    })
    await openGraph(page)
    const card = page.locator('.react-flow__node[data-id="node-b"]')
    await card.getByTestId('text-card-header').click({ position: { x: 4, y: 4 } })
    await card.getByTestId('text-card-header').click({ button: 'right', position: { x: 4, y: 4 } })
    await page.getByRole('menuitem', { name: /^Comparer avec/ }).click()
    await checkWindow(page, 'comparer deux répliques', modal(page), /^La lame, Personnage A, 2 réponses$/)

    // « À ÉCRIRE » d'une réponse n'est sur la carte qu'au zoom de lecture.
    await page.getByRole('button', { name: 'Dézoomer' }).click()
    await page.getByRole('button', { name: 'À écrire : la suite de la réponse 04' }).first().press('Enter')
    await page.getByTestId('write-slot-instructions').press('Control+Enter')
    await expect(page.getByTestId('write-slot-draft').first()).toContainText('Voici la lame.', { timeout: E2E_MS.graphField })
    jobs.append(
      0,
      completeEvent(singleNodeResult('START', { id: 'node-gen', speaker: 'Personnage A', line: 'Voici la lame.' }, { choiceIndex: 3 })),
    )
    const generated = page.locator('.react-flow__node[data-id="node-gen"]')
    await expect(generated).toBeAttached({ timeout: E2E_MS.graphField })
    await generated.getByRole('button', { name: /^Variante/ }).press('Enter')
    await expect.poll(() => jobs.jobIds.length, { timeout: E2E_MS.ui }).toBe(2)
    jobs.append(
      1,
      completeEvent(singleNodeResult('START', { id: 'node-gen', speaker: 'Personnage A', line: 'Une autre lame.' }, { choiceIndex: 3 })),
    )
    await expect(generated.getByTestId('reply-options-counter')).toHaveText('2/2', { timeout: E2E_MS.graphField })
    await page.getByRole('button', { name: 'SCRIPT' }).press('Enter')
    const compare = page.getByTestId('reply-options-compare')
    await expect(compare).toBeVisible({ timeout: E2E_MS.graphField })
    await compare.press('Enter')
    await checkWindow(page, 'comparer les options', modal(page), /compar|Sans titre/i)
  })
})

test.describe('Lien « Aller au contenu »', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  const inMain = (page: Page) => page.evaluate(() => document.activeElement?.closest('main') !== null && document.activeElement !== document.body)

  test('premier TAB de chaque page, y compris après une navigation ; il mène au contenu', async ({ page }) => {
    const link = page.getByRole('link', { name: 'Aller au contenu' })
    for (const url of ['/scene', '/fiches', '/reglages?section=apparence', '/profils?section=voix', '/usage', '/aide', '/admin?tab=users', sceneUrl('graphe'), sceneUrl('jouer')]) {
      await page.goto(url)
      await expect(page.locator('h1').first()).toBeAttached({ timeout: E2E_MS.documentLoad })
      await page.waitForLoadState('networkidle')
      await page.keyboard.press('Tab')
      await expect(link, url).toBeFocused()
      await expect(link, url).toBeInViewport()
      await page.keyboard.press('Enter')
      await expect.poll(() => inMain(page), { message: url }).toBe(true)
    }
    await page.goto('/scene')
    await expect(page.getByTestId('scene-home-row').first()).toBeVisible({ timeout: E2E_MS.documentLoad })
    await page.getByRole('link', { name: 'Aide' }).first().press('Enter')
    await expect(page).toHaveURL(/\/aide/)
    await expect(page.getByTestId('scene-home-row')).toHaveCount(0)
    await expect(page.locator('h1').first()).toBeAttached({ timeout: E2E_MS.documentLoad })
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
  })

  test('Script : TAB va à la suite à écrire, le lien reste le premier élément de la page', async ({ page }) => {
    await openScript(page)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Aller au contenu' })).not.toBeFocused()
    expect(await activeInfo(page)).toMatch(/écrire|Écrire/)
    const first = await page.evaluate(() => document.querySelector('a[href], button, input, [tabindex="0"]')?.textContent)
    expect(first).toBe('Aller au contenu')
  })
})

test('Script lu par ses titres : la scène, puis une réplique après l’autre', async ({ page }) => {
  await openScript(page)
  await page.waitForTimeout(E2E_MS.viewSettle)
  const titles = await page.getByRole('heading').evaluateAll((all) => all.map((one) => `${one.tagName} ${one.textContent?.trim()}`))
  expect(titles[0]).toBe(`H1 ${TITLE}`)
  expect(titles.filter((title) => title.startsWith('H2 ')).join(' | ')).toMatch(/Ouverture.*La lame/)
})

/** Aucun repère visuel : tout se trouve par son rôle et son nom, et se fait aux touches. */
test('parcours sans écran : ouvrir, lire, écrire, relier, générer, jouer, exporter', async ({ page, request }) => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.saveHeavy)
  const spoken = await listen(page)
  const jobs = await mockWriteSlotJobs(page, { progressive: true, hold: true, events: () => [draftEvent('Partez donc.')] })
  const saved = async () => {
    const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
    return ((await res.json()) as { document: typeof FIXTURE_DOC }).document
  }

  // Ouvrir.
  await page.goto('/scene')
  await page.getByRole('searchbox').or(page.getByRole('textbox')).first().fill(TITLE)
  await page.getByRole('link', { name: new RegExp(TITLE) }).or(page.getByRole('button', { name: new RegExp(`^${TITLE}`) })).first().press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible({ timeout: E2E_MS.documentLoad })
  await page.keyboard.press('Alt+1')
  const opening = page.getByRole('article', { name: /Ouverture/ })
  await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })

  // Lire, écrire.
  const line = opening.getByRole('button', { name: /^Réplique de Personnage A : Je répare toute la caravane.*, Entrée pour écrire$/ })
  await line.press('Enter')
  await expect(opening.getByRole('textbox', { name: 'Réplique de Personnage A' })).toBeFocused()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Vite.')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await saved()).nodes[0].line, { timeout: E2E_MS.graphLoad }).toContain('pièce. Vite.')

  // Relier la réponse 3.
  await opening.getByRole('button', { name: 'Ajouter une mécanique' }).nth(2).press('Enter')
  await page.getByRole('button', { name: 'Relier à… : la réponse 03' }).press('Enter')
  await expect(page.getByRole('combobox', { name: 'Relier la réponse 03 à' })).toBeFocused()
  await page.keyboard.type('La lame')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await saved()).nodes[0].choices?.[2].targetNode, { timeout: E2E_MS.graphLoad }).toBe('node-b')

  // Générer la suite de la réponse 4.
  await opening.getByRole('button', { name: 'Suivre la réponse 04 · SUITE À ÉCRIRE' }).press('Enter')
  await page.getByRole('region', { name: 'Suite à écrire' }).getByRole('textbox', { name: /consigne/i }).press('Control+Enter')
  await expect.poll(spoken, { timeout: E2E_MS.graphField }).toContain('Génération en cours')
  await expect.poll(() => jobs.jobIds.length, { timeout: E2E_MS.ui }).toBe(1)
  jobs.append(
    0,
    completeEvent(singleNodeResult('START', { id: 'node-gen', speaker: 'Personnage A', line: 'Partez donc.' }, { choiceIndex: 3 })),
  )
  await expect.poll(spoken, { timeout: E2E_MS.graphField }).toContain('Réplique générée')
  await expect(page.getByRole('article', { name: /Personnage A/ }).last()).toContainText('Partez donc.')

  // Une carte du Graphe se nomme avant de se lire.
  await page.getByRole('button', { name: 'GRAPHE' }).press('Enter')
  const card = page.getByRole('group', { name: 'Ouverture, Personnage A, 4 réponses' })
  await expect(card).toBeVisible({ timeout: E2E_MS.documentLoad })
  await expect(card).toHaveAccessibleDescription(/^ENTRÉE : écrire la réplique\. TAB : carte suivante\./)

  // Exporter.
  await page.getByRole('button', { name: /^Actions/ }).press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Export Unity' }).press('Enter')
  await page.getByRole('button', { name: /^Télécharger/ }).press('Enter')
  await download

  // Jouer.
  await page.keyboard.press('Alt+3')
  await page
    .getByRole('region', { name: 'Réplique en cours Ouverture de Personnage A' })
    .getByRole('button', { name: /^Voici la lame\./ })
    .press('Enter')
  await expect(page.getByRole('region', { name: 'Réplique en cours La lame de Personnage A' })).toContainText('Belle pièce.')
})
