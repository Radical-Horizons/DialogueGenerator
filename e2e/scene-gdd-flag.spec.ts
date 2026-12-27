/**
 * Un flag défini dans le GDD (base Notion « Flags »), absent de `FlagCatalog.csv`, se pose comme
 * effet d'une réponse : trouvé par le champ, ses états proposés, relu par GET. Aucun appel LLM.
 */
import { test, expect } from '@playwright/test'

import { gotoSceneGraphAndWaitForDocument, seedDocumentWithRetry, uniqueE2EDocumentId } from './helpers'
import { E2E_MS, E2E_TEST_TIMEOUT_MS } from './timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Preuve UI : dossier où poser des captures (absent : aucune capture). */
const CAPTURES_DIR = process.env.E2E_CAPTURES_DIR

interface CatalogFlag {
  id: string
  semanticType: string
  enumValues: string[]
  inUnity: boolean
}

test.describe('Flag du GDD dans une scène', () => {
  test.setTimeout(E2E_TEST_TIMEOUT_MS.graphHeavy)

  let fixtureId = ''

  test.beforeEach(async ({ request }, testInfo) => {
    fixtureId = uniqueE2EDocumentId('e2e-scene-gdd-flag', testInfo)
    await seedDocumentWithRetry(request, API_BASE, fixtureId, {
      schemaVersion: '1.1.0',
      title: 'Flag du GDD',
      nodes: [
        {
          id: 'START',
          title: 'Ouverture',
          speaker: 'Grish',
          line: 'La Krypte reste close.',
          choices: [{ choiceId: 'e2e_a', text: 'Ouvre-la.', targetNode: 'END' }],
        },
      ],
    })
  })

  test.afterEach(async ({ request }) => {
    const res = await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
    if (!res.ok() && res.status() !== 404) throw new Error(`Cleanup DELETE failed ${res.status()}`)
  })

  test('posé comme effet d’une réponse, avec ses états, et relu par GET', async ({ page, request }) => {
    const catalog = (await (await request.get(`${API_BASE}/api/v1/mechanics/flags`)).json()) as { flags: CatalogFlag[] }
    const flag = catalog.flags.find((f) => !f.inUnity && f.semanticType === 'enum' && f.enumValues.length > 1)
    if (!flag) throw new Error('Aucun flag enum du GDD au catalogue')
    const state = flag.enumValues[1]

    await gotoSceneGraphAndWaitForDocument(page, fixtureId)
    await page.getByRole('button', { name: 'Ajouter une mécanique' }).first().click()
    const popover = page.getByRole('dialog', { name: 'Mécaniques de la réponse' })
    await popover.getByRole('button', { name: 'Ajouter : Effets' }).click()
    await popover.getByLabel('Ajouter un effet').selectOption('set_enum')
    await popover.getByLabel("Flag de l'effet").fill(flag.id.toLowerCase())
    await popover.getByLabel("État posé par l'effet").selectOption(state)
    if (CAPTURES_DIR) await page.screenshot({ path: `${CAPTURES_DIR}/flag-gdd-effet.png` })

    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_BASE}/api/v1/documents/${encodeURIComponent(fixtureId)}`)
          const { document } = (await res.json()) as {
            document: { nodes: Array<{ id: string; choices?: Array<{ choiceEffects?: unknown[] }> }> }
          }
          return document.nodes.find((n) => n.id === 'START')?.choices?.[0]?.choiceEffects
        },
        { timeout: E2E_MS.documentLoad },
      )
      .toEqual([expect.objectContaining({ kind: 'set_enum', flagId: flag.id, value: state })])
  })
})
