/**
 * Régénérer avec une consigne et « Voir le prompt », en scène, sur le **vrai serveur** et son client
 * LLM factice (`scripts/e2e-dummy-llm.cjs`) : consigne envoyée, gardée dans l'option et la version,
 * jamais dans le document ; une seule fenêtre du prompt, depuis la carte et depuis le Script.
 */
import { test, expect, type Page } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, showCardAtFullZoom, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.REDO_CAPTURES_DIR
const FIRST = 'Une menace à peine voilée.'
const SECOND = 'Plus sec, sans excuses.'

test.describe('Régénérer avec une consigne, voir le prompt', () => {
  test.skip(process.env.E2E_DUMMY_LLM !== '1', 'Vrai serveur au client factice seulement')
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)
  test.use({ actionTimeout: E2E_MS.control })

  let id = ''

  test.beforeEach(async ({ request }, testInfo) => {
    id = `${uniqueE2EDocumentId('e2e-redo', testInfo)}-${Date.now().toString(36)}`
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Vous voilà enfin.', choices: [{ choiceId: 'e2e_a', text: 'Je repars.' }] },
      ],
    })
  })
  test.afterEach(async ({ request }) => {
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  /** Consignes des générations parties du navigateur. */
  function sentInstructions(page: Page): string[] {
    const sent: string[] = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/graph/generate-node/jobs')) {
        sent.push((r.postDataJSON() as { user_instructions: string }).user_instructions)
      }
    })
    return sent
  }

  async function generatedNodeId(page: Page): Promise<string> {
    const read = () =>
      page.evaluate(() => {
        const api = (window as unknown as { __graphStoreE2E: { getState: () => { nodes: Array<{ id: string }> } } }).__graphStoreE2E
        return api.getState().nodes.find((node) => node.id !== 'START')?.id ?? null
      })
    await expect.poll(read, { timeout: E2E_MS.documentLoad }).not.toBeNull()
    return (await read()) as string
  }

  test('carte : consigne préremplie, estimée, envoyée ; prompt lisible', async ({ page, request }) => {
    const sent = sentInstructions(page)
    await gotoSceneGraphAndWaitForDocument(page, id)
    const start = await showCardAtFullZoom(page, 'START')
    await page.evaluate(() => {
      const e2e = window as unknown as {
        __graphViewStoreE2E: { getState: () => { requestWriteSlot: (nodeId: string, choiceIndex: number) => void } }
      }
      e2e.__graphViewStoreE2E.getState().requestWriteSlot('START', 0)
    })
    const slot = start.getByTestId('card-write-slot')
    await slot.getByTestId('write-slot-instructions').fill(FIRST)
    await expect(async () => {
      if ((await slot.getAttribute('data-slot-status')) === 'rest') await slot.getByTestId('write-slot-instructions').press('Control+Enter')
      await expect(slot).not.toHaveAttribute('data-slot-status', 'rest', { timeout: 1_000 })
    }).toPass({ timeout: E2E_MS.ui })

    const nodeId = await generatedNodeId(page)
    const card = await showCardAtFullZoom(page, nodeId)
    const footer = card.getByTestId('text-card-pending-actions')
    await expect(footer.getByRole('button')).toHaveText(['Garder', 'Réessayer', 'Variante', 'Rejeter', 'Consigne'])
    // Les cinq boutons sur une seule rangée : « Consigne » n'allonge pas la carte.
    const tops = await footer.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top))
    expect(new Set(tops).size).toBe(1)

    await footer.getByRole('button', { name: 'Consigne' }).click()
    const field = footer.getByTestId('redo-instructions')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue(FIRST)
    // ÉCHAP la referme et rend le focus à la carte.
    const cardNode = page.locator(`.react-flow__node[data-id="${nodeId}"]`)
    await field.press('Escape')
    await expect(field).toHaveCount(0)
    await expect(cardNode).toBeFocused()
    await footer.getByRole('button', { name: 'Consigne' }).click()
    await field.fill(SECOND)
    await expect(footer.getByTestId('redo-estimate')).toContainText('€', { timeout: E2E_MS.documentLoad })
    if (CAPTURES_DIR) await card.screenshot({ path: `${CAPTURES_DIR}/consigne-carte.png` })
    await field.press('Control+Enter')
    // Avant l'arrivée : la réplique posée refait mesurer les cartes (`reprojectDocument`), et une carte
    // masquée le temps d'une image peut y perdre le focus.
    await expect(cardNode).toBeFocused()
    await expect(card.getByTestId('reply-options-counter')).toHaveText('2/2', { timeout: E2E_MS.documentLoad })
    await expect(footer.getByTestId('redo-instructions')).toHaveCount(0)
    expect(sent).toHaveLength(2)
    expect(sent[0]).toContain(FIRST)
    expect(sent[1]).toContain(SECOND)
    expect(sent[1]).not.toContain(FIRST)

    // Menu de la carte.
    await card.getByTestId('text-card-header').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Voir le prompt' }).click()
    const viewer = page.getByTestId('prompt-viewer')
    await expect(viewer).toHaveCount(1)
    // Le client factice n'enregistre aucun prompt : la fenêtre le dit.
    await expect(viewer.getByRole('heading')).toHaveText('PROMPT RECONSTRUIT')
    await expect(viewer).toContainText('ce n’est pas le texte envoyé')
    await expect(viewer).toContainText('Je repars.')
    await expect(viewer).toContainText(SECOND)
    // La carte sélectionnée derrière la fenêtre n'entend pas les touches.
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Delete')
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
    await expect(cardNode).toHaveCount(1)

    // Script : tiroir Versions, consigne gardée dans la version, même fenêtre.
    await page.keyboard.press('Alt+1')
    await page.getByTestId('script-view').getByTestId('versions-button').click()
    const drawer = page.getByTestId('scene-versions-drawer')
    // Le client factice rend toujours le même texte : la variante n'ajoute pas de version.
    await expect(drawer.getByTestId('versions-row-instruction')).toContainText(FIRST)
    await drawer.getByRole('button', { name: 'Voir le prompt' }).click()
    await expect(viewer).toBeVisible()
    if (CAPTURES_DIR) await viewer.screenshot({ path: `${CAPTURES_DIR}/voir-le-prompt.png` })
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('button', { name: 'Voir le prompt' })).toBeFocused()

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          return JSON.stringify(await res.json())
        },
        { timeout: E2E_MS.documentLoad },
      )
      .toContain(nodeId)
    const saved = JSON.stringify(await (await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)).json())
    expect(saved).not.toContain(SECOND)
    expect(saved).not.toContain(FIRST)
  })
})
