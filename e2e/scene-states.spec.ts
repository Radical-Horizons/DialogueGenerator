/**
 * Story 20.10 : 409 pendant la frappe dans une scène. Un autre onglet enregistre le même dialogue
 * (révision montée) pendant que l'auteur écrit dans un bloc du Script : les deux versions sont
 * réunies, l'annonce « SCÈNE MODIFIÉE AILLEURS · LES DEUX VERSIONS SONT RÉUNIES » apparaît dans la
 * région des toasts de la scène, et le texte tapé est relu par le GET. À deux pages : `scene-conflict`.
 * Aucun appel LLM.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'
import { seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'

type StoredDocument = { document: { nodes?: Array<{ id: string; line?: string }> } & Record<string, unknown>; revision: number }

async function readDocument(request: APIRequestContext, id: string): Promise<StoredDocument> {
  const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  expect(res.ok()).toBe(true)
  return (await res.json()) as StoredDocument
}

async function lineOf(request: APIRequestContext, id: string, nodeId: string): Promise<string | undefined> {
  return (await readDocument(request, id)).document.nodes?.find((n) => n.id === nodeId)?.line
}

test.describe('États transverses de la scène (story 20.10)', () => {
  test.afterEach(async ({ request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-states', testInfo)
    await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`)
  })

  test('409 pendant la frappe : versions réunies, annonce de la scène, texte relu', async ({ page, request }, testInfo) => {
    const id = uniqueE2EDocumentId('e2e-scene-states', testInfo)
    await seedDocumentWithRetry(request, API_BASE, id, {
      schemaVersion: '1.2.0',
      title: `États e2e ${id}`,
      nodes: [
        {
          id: 'START',
          speaker: 'Forgeron',
          line: 'Bienvenue à la forge.',
          choices: [{ choiceId: 'c-1', text: 'Montrez-moi la lame.', targetNode: 'node-lame' }],
        },
        { id: 'node-lame', title: 'La lame', speaker: 'Forgeron', line: 'Elle chante', choices: [{ choiceId: 'c-2', text: 'Belle.' }] },
      ],
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=script`)
    const block = page.getByRole('article', { name: 'Réplique La lame de Forgeron' })
    await expect(block).toBeVisible({ timeout: E2E_MS.graphLoad })

    await block.getByText('Elle chante').click()
    const field = block.getByRole('textbox', { name: 'Réplique de Forgeron' })
    await expect(field).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' abc')
    await expect.poll(() => lineOf(request, id, 'node-lame'), { timeout: E2E_MS.graphLoad }).toBe('Elle chante abc')

    // Un autre onglet enregistre le même dialogue : la révision du serveur monte.
    const stored = await readDocument(request, id)
    const concurrent = await request.put(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`, {
      data: { document: { ...stored.document, title: `États e2e ${id} (ailleurs)` }, revision: stored.revision },
    })
    expect(concurrent.ok()).toBe(true)

    // L'auteur continue d'écrire dans le même champ.
    await expect(field).toBeFocused()
    await page.keyboard.type('def')

    const announce = page.getByTestId('scene-toast-region').getByTestId('scene-toast')
    await expect(announce).toContainText('SCÈNE MODIFIÉE AILLEURS', { timeout: E2E_MS.graphLoad })
    await expect(announce).toContainText('LES DEUX VERSIONS SONT RÉUNIES')
    await expect(page.getByTestId('scene-status-bar')).toContainText(/(^|[^ ])ENREGISTRÉ/, { timeout: E2E_MS.graphLoad })
    await expect.poll(() => lineOf(request, id, 'node-lame'), { timeout: E2E_MS.graphLoad }).toBe('Elle chante abcdef')
    // Le long message ne sert qu'à un enregistrement qui aboutit après la sortie de la scène.
    await expect(page.getByText(/avait été modifiée ailleurs/)).toHaveCount(0)
    expect((await readDocument(request, id)).document.title).toBe(`États e2e ${id} (ailleurs)`)
  })
})
