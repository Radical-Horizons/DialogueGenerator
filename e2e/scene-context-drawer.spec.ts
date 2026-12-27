/**
 * Story 20.25 lot A : le tiroir Contexte s'ouvre depuis la barre d'état d'une scène, montre
 * les sections du prompt (aperçu serveur, aucun appel LLM) et règle le budget de la fiche.
 */
import { test, expect } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

const SCENE_DOC = {
  schemaVersion: '1.2.0',
  title: 'Tiroir Contexte e2e',
  scene: {
    npcs: [{ name: 'Forgeron e2e', entryId: null }],
    pc: { name: 'Uresaïr', entryId: null },
    place: null,
    brief: 'Une rencontre au bord de la route.',
    linkedEntries: [],
  },
  nodes: [
    {
      id: 'START',
      speaker: 'Forgeron e2e',
      line: 'Bonjour, voyageuse.',
      choices: [{ text: 'Bonjour.', targetNode: 'END' }],
    },
  ],
}

test.describe('Tiroir Contexte (story 20.25)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-context-drawer', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('CONTEXTE ouvre le tiroir : sections, budget écrit dans la fiche, ÉCHAP ferme', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-context-drawer', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, SCENE_DOC)
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
    const context = page.getByTestId('scene-context-count')
    await expect(context).toBeVisible({ timeout: E2E_MS.graphLoad })
    await expect(context).toHaveAttribute('aria-expanded', 'false')

    const preview = page.waitForResponse(
      (response) => response.url().includes('/graph/prompt-preview') && response.ok(),
      { timeout: E2E_MS.graphLoad },
    )
    await context.click()
    const drawer = page.getByRole('dialog', { name: 'Contexte de génération' })
    await expect(drawer).toBeVisible()
    await preview

    await expect(drawer.getByTestId('context-drawer-total')).toBeVisible({ timeout: E2E_MS.ui })
    for (const name of [
      'Fiche de scène',
      'Fiches liées',
      'Chemin parcouru',
      "Consignes du profil d'auteur",
      'Instructions techniques',
    ]) {
      await expect(drawer.getByRole('region', { name })).toBeVisible()
    }
    await expect(drawer.getByText("SUITE DE L'OUVERTURE")).toBeVisible()

    const budgeted = page.waitForRequest(
      (req) =>
        req.url().includes('/graph/prompt-preview') &&
        (req.postDataJSON() as { max_context_tokens?: number } | null)?.max_context_tokens === 20000,
      { timeout: E2E_MS.graphLoad },
    )
    await drawer.getByTestId('context-drawer-budget').selectOption('20000')
    await budgeted
    await expect(drawer.getByTestId('context-drawer-budget-sentence')).toContainText(/^20.000 :/, { timeout: E2E_MS.graphLoad })

    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(context).toBeFocused()

    // La fiche porte le budget une fois enregistrée (autosave).
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
          const body = (await res.json()) as { document?: { scene?: { contextBudget?: number } } }
          return body.document?.scene?.contextBudget
        },
        { timeout: E2E_MS.graphLoad },
      )
      .toBe(20000)
  })
})
