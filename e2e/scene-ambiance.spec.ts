/**
 * Ambiance (story 20.20 lot A, board `Ambiance`) : la teinte choisie dans la fiche dépliée colore
 * la puce de lieu, le lavis de la zone de lecture et le point du classeur, et s'enregistre dans la
 * fiche (relue par le listing) ; Réglages › Apparence › Ambiance « Aucune » rend l'écran du board
 * `Main` : ni lavis, ni point, ni marge de pastilles. Aucun appel LLM.
 * Lot B (images) : une image générée dans la page (canvas, jamais une image d'auteur) déposée par
 * « Image… » de la fiche dépliée donne le portrait de la puce et de la marge et le filigrane du
 * bandeau ; en Réduite, aucune requête `/gdd-images`. Captures cadrées dans `tmp/`.
 * Lot C (accueil, graphe) : Couvertures par défaut, couverture illustrée par l'image du lieu,
 * Liste gardée après rechargement ; médaillon du locuteur au palier « écrire », absent à « situer ».
 */
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { test, expect, type Page } from '@playwright/test'

import { sceneCardOf, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
const SETTINGS_URL = `${API_BASE}/api/v1/users/me/settings/interface`
const DEFAULT_APPEARANCE = {
  theme: 'nuit',
  fontSize: 19,
  measure: 72,
  density: 'confort',
  motion: 'systeme',
  ambiance: 'pleine',
}
const TITLE = 'Ambiance e2e'
const CAPTURES = path.join(process.cwd(), 'tmp', 'e2e-ambiance-images')

/** PNG dessiné dans la page : un dégradé et un disque, aucune image d'auteur. */
async function generatedPng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 480
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createLinearGradient(0, 0, 480, 480)
    gradient.addColorStop(0, '#c0703a')
    gradient.addColorStop(1, '#2a4f7a')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 480, 480)
    ctx.fillStyle = '#f2d8a0'
    ctx.beginPath()
    ctx.arc(240, 170, 110, 0, Math.PI * 2)
    ctx.fill()
    return canvas.toDataURL('image/png')
  })
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

const SCENE_DOC = {
  schemaVersion: '1.2.0',
  title: TITLE,
  scene: {
    npcs: [{ name: "Grish T'vok", entryId: null }],
    pc: { name: 'Uresaïr', entryId: null },
    place: { name: 'Caravane-atelier', entryId: null },
    brief: 'Deux mains pour une fissure.',
    linkedEntries: [],
  },
  nodes: [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: "Grish T'vok",
      line: 'Je répare toute la caravane, Maîtresse.',
      choices: [{ choiceId: 'e2e_a', text: 'Et la lame ?', targetNode: 'END' }],
    },
  ],
}

test.describe('Ambiance de la scène', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''
  let previousAppearance: unknown = undefined

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-ambiance', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, SCENE_DOC)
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

  test('teinte choisie dans la fiche : puce, lavis, point du classeur, enregistrée ; Aucune : écran du board Main', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    const opening = page.getByRole('article', { name: /Réplique Ouverture de Grish/ })
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })

    // Pleine (défaut) : pastille du locuteur dans la marge du Script, halo de la teinte.
    await expect(opening.getByTestId('script-margin-pastille')).toHaveText('GT')
    await expect(page.getByTestId('scene-main')).toHaveAttribute('data-ambiance-tint', /.+/)

    await page.getByRole('button', { name: /déplier la fiche/ }).click()
    const tints = page.getByRole('radiogroup', { name: 'Teinte' })
    await expect(tints.getByRole('radio')).toHaveCount(8)
    await tints.getByRole('radio', { name: 'Mousse' }).click()
    await expect(tints.getByRole('radio', { name: 'Mousse' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('button', { name: /replier la fiche/ }).click()

    await expect(page.getByTestId('scene-sheet-place-chip')).toHaveText(/LIEU\s*Caravane-atelier\s*MOUSSE/)
    await expect(page.getByTestId('scene-main')).toHaveAttribute('data-ambiance-tint', 'mousse')
    await expect(page.getByTestId('scene-ambiance-status')).toHaveText('AMBIANCE PLEINE · MOUSSE')
    const row = page.getByTestId('scene-binder-item').filter({ hasText: TITLE })
    await expect(row.getByTestId('scene-binder-tint')).toHaveAttribute('data-tint', 'mousse')

    // La teinte vit dans la fiche (fichier compagnon), relue par le listing.
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/unity-dialogues`)
          const { dialogues } = (await res.json()) as {
            dialogues: Array<{ filename: string; place_tint?: string | null }>
          }
          return dialogues.find((d) => d.filename.replace(/\.json$/, '') === fixtureId)?.place_tint ?? null
        },
        { timeout: E2E_MS.documentLoad },
      )
      .toBe('mousse')

    // Réglages › Apparence › Ambiance « Aucune ».
    await page.goto('/reglages?section=apparence')
    const ambiance = page.getByTestId('appearance-ambiance')
    await expect(ambiance).toBeVisible({ timeout: E2E_MS.ui })
    await ambiance.getByRole('radio', { name: /Aucune/ }).click()
    await expect(page.locator('html')).toHaveAttribute('data-ambiance', 'aucune')
    // Le compte l'emporte à l'hydratation : attendre qu'il ait reçu « Aucune » avant de naviguer,
    // sinon l'envoi encore en vol laisse relire « Pleine » (vu une fois sur quatre).
    await expect
      .poll(
        async () => {
          const res = await request.get(SETTINGS_URL)
          return ((await res.json()) as { appearance?: { ambiance?: string } }).appearance?.ambiance ?? null
        },
        { timeout: E2E_MS.ui },
      )
      .toBe('aucune')

    await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
    await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
    await expect(page.getByTestId('scene-main')).not.toHaveAttribute('data-ambiance-tint', /.*/)
    await expect(page.getByTestId('script-margin-pastille')).toHaveCount(0)
    await expect(page.getByTestId('scene-binder-tint')).toHaveCount(0)
    await expect(page.getByTestId('scene-ambiance-status')).toHaveCount(0)
    await expect(page.getByTestId('scene-sheet-place-chip')).toHaveText(/^LIEU\s*Caravane-atelier$/)
  })

  test('lot B : « Image… » de la fiche dépliée ⇒ portrait en puce et en marge, filigrane ; Réduite ⇒ aucune requête', async ({
    page,
    request,
  }) => {
    const entryId = randomBytes(16).toString('hex')
    const doc = {
      ...SCENE_DOC,
      scene: { ...SCENE_DOC.scene, npcs: [{ name: "Grish T'vok", entryId }] },
    }
    await seedDocumentWithRetry(request, API_BASE, fixtureId, doc)
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=script`)
      const opening = page.getByRole('article', { name: /Réplique Ouverture de Grish/ })
      await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
      await expect(opening.getByTestId('script-margin-pastille')).toHaveText('GT')

      await page.getByRole('button', { name: /déplier la fiche/ }).click()
      await page.getByLabel("Fichier image de Grish T'vok").setInputFiles({
        name: 'grish.png',
        mimeType: 'image/png',
        buffer: await generatedPng(page),
      })
      await expect(page.getByText('IMAGE ENREGISTRÉE')).toBeVisible({ timeout: E2E_MS.ui })
      await page.getByRole('button', { name: /replier la fiche/ }).click()

      const portrait = page.getByTestId('scene-sheet-portrait')
      await expect(portrait).toBeVisible({ timeout: E2E_MS.ui })
      await expect(portrait).toHaveJSProperty('naturalWidth', 192)
      await expect(page.getByTestId('scene-sheet-filigrane')).toBeVisible()
      await expect(opening.getByTestId('script-margin-portrait')).toBeVisible()
      await expect(opening.getByTestId('script-margin-pastille')).toHaveCount(0)

      // Le serveur sert la variante versionnée avec un cache long.
      const index = (await (await request.get(`${API_BASE}/api/v1/gdd-images`)).json()) as {
        images: Record<string, { version: string; source: string }>
      }
      expect(index.images[entryId]?.source).toBe('manual')
      const served = await request.get(
        `${API_BASE}/api/v1/gdd-images/${entryId}/portrait?v=${index.images[entryId].version}`,
      )
      expect(served.headers()['content-type']).toBe('image/webp')
      expect(served.headers()['cache-control']).toContain('immutable')

      await page.getByTestId('scene-sheet').screenshot({ path: path.join(CAPTURES, '01-bandeau-portrait-filigrane.png') })
      // Cadre élargi : la marge de 44 px déborde à gauche du bloc.
      const marginBox = await opening.getByTestId('script-margin-portrait').boundingBox()
      const blockBox = await opening.boundingBox()
      if (marginBox && blockBox) {
        const x = Math.max(0, marginBox.x - 16)
        const y = Math.max(0, Math.min(marginBox.y, blockBox.y) - 16)
        await page.screenshot({
          path: path.join(CAPTURES, '02-marge-portrait.png'),
          clip: { x, y, width: Math.min(720, blockBox.x + blockBox.width - x + 16), height: Math.min(260, blockBox.height + 32) },
        })
      }

      // Réduite : rechargée, la scène n'émet aucune requête d'image.
      await request.put(SETTINGS_URL, { data: { appearance: { ...DEFAULT_APPEARANCE, ambiance: 'reduite' } } })
      const imageRequests: string[] = []
      page.on('request', (req) => {
        if (req.url().includes('/gdd-images')) imageRequests.push(req.url())
      })
      await page.reload()
      await expect(opening).toBeVisible({ timeout: E2E_MS.documentLoad })
      await expect(page.locator('html')).toHaveAttribute('data-ambiance', 'reduite')
      await expect(opening.getByTestId('script-margin-pastille')).toHaveText('GT')
      await expect(page.getByTestId('scene-sheet-portrait')).toHaveCount(0)
      await expect(page.getByTestId('scene-sheet-filigrane')).toHaveCount(0)
      await page.waitForLoadState('networkidle')
      expect(imageRequests).toEqual([])
    } finally {
      const res = await request.delete(`${API_BASE}/api/v1/gdd-images/${entryId}`)
      if (!res.ok() && res.status() !== 404) {
        throw new Error(`Cleanup image DELETE failed ${res.status()}`)
      }
    }
  })

  test('lot C : accueil en Couvertures (illustration du lieu), Liste gardée ; médaillon au palier « écrire »', async ({
    page,
    request,
  }) => {
    const placeId = randomBytes(16).toString('hex')
    const npcId = randomBytes(16).toString('hex')
    const doc = {
      ...SCENE_DOC,
      title: `${TITLE} ${fixtureId}`,
      scene: {
        ...SCENE_DOC.scene,
        npcs: [{ name: "Grish T'vok", entryId: npcId }],
        place: { name: 'Caravane-atelier', entryId: placeId, tint: 'braise' },
      },
    }
    await seedDocumentWithRetry(request, API_BASE, fixtureId, doc)
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/scene')
      const home = page.getByTestId('scene-home')
      await expect(home).toBeVisible({ timeout: E2E_MS.dashboardList })
      // Image du lieu déposée par l'API (PNG dessiné dans la page) : la couverture la reprend.
      const uploaded = await request.put(`${API_BASE}/api/v1/gdd-images/${placeId}`, {
        multipart: { file: { name: 'lieu.png', mimeType: 'image/png', buffer: await generatedPng(page) } },
      })
      expect(uploaded.ok()).toBe(true)
      // Portrait du PNJ : la couverture garde l'image du lieu (priorité), le médaillon du graphe le montre.
      const portrait = await request.put(`${API_BASE}/api/v1/gdd-images/${npcId}`, {
        multipart: { file: { name: 'pnj.png', mimeType: 'image/png', buffer: await generatedPng(page) } },
      })
      expect(portrait.ok()).toBe(true)
      await page.reload()

      await expect(home.getByRole('button', { name: 'COUVERTURES' })).toHaveAttribute('aria-pressed', 'true', {
        timeout: E2E_MS.dashboardList,
      })
      await home.getByTestId('scene-home-search').fill(fixtureId)
      const card = home.getByTestId('scene-home-row').filter({ hasText: fixtureId })
      await expect(card).toHaveAttribute('data-view', 'couvertures', { timeout: E2E_MS.dashboardList })
      const cover = card.getByTestId('scene-cover')
      await expect(cover).toHaveAttribute('data-kind', 'illustration', { timeout: E2E_MS.ui })
      await expect(cover.getByTestId('scene-cover-illustration')).toHaveJSProperty('naturalWidth', 960)
      await expect(cover.getByTestId('scene-cover-label')).toHaveText('CARAVANE-ATELIER')
      await card.screenshot({ path: path.join(CAPTURES, '03-carte-couverture.png') })

      // Vue Liste : gardée sur ce poste, relue après rechargement.
      await home.getByRole('button', { name: 'LISTE' }).click()
      await expect(home.getByRole('list', { name: 'Toutes les scènes' })).toHaveAttribute('data-view', 'liste')
      await page.reload()
      await expect(page.getByTestId('scene-home').getByRole('button', { name: 'LISTE' })).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: E2E_MS.dashboardList },
      )
      await page.getByTestId('scene-home').getByRole('button', { name: 'COUVERTURES' }).click()

      // Graphe : médaillon du locuteur au palier « écrire », rien au palier « situer ».
      await page.goto(`/scene?scene=${encodeURIComponent(fixtureId)}&vue=graphe`)
      const opening = await showCardAtFullZoom(page, 'START')
      const medallion = opening.getByTestId('text-card-medallion-portrait')
      await expect(medallion).toHaveJSProperty('naturalWidth', 192, { timeout: E2E_MS.ui })
      await expect(medallion).toHaveCSS('width', '20px')
      const box = await opening.boundingBox()
      expect(box).not.toBeNull()
      await page.screenshot({
        path: path.join(CAPTURES, '04-medaillon.png'),
        clip: { x: box!.x - 12, y: box!.y - 12, width: Math.min(box!.width, 380) + 24, height: Math.min(box!.height, 120) + 24 },
      })
      await page.evaluate(() => {
        const api = (window as unknown as {
          __graphViewStoreE2E?: {
            getState: () => { reactFlowInstance: { setViewport: (v: { x: number; y: number; zoom: number }) => void } | null }
          }
        }).__graphViewStoreE2E
        api?.getState().reactFlowInstance?.setViewport({ x: 40, y: 40, zoom: 0.3 })
      })
      await expect(page.getByTestId('graph-zoom-level')).toContainText('SITUER', { timeout: E2E_MS.ui })
      await expect(sceneCardOf(page, 'START').getByTestId('text-card-medallion')).toHaveCount(0)
      await expect(sceneCardOf(page, 'START').getByTestId('text-card-medallion-portrait')).toHaveCount(0)
    } finally {
      for (const entryId of [placeId, npcId]) {
        const res = await request.delete(`${API_BASE}/api/v1/gdd-images/${entryId}`)
        if (!res.ok() && res.status() !== 404) {
          throw new Error(`Cleanup image DELETE failed ${res.status()}`)
        }
      }
    }
  })
})
