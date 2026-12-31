/**
 * Aides communes aux specs `templates-*`.
 *
 * Les templates se gèrent dans Profils › Templates (`/profils?section=templates`) et
 * s'appliquent / s'enregistrent depuis le menu « fiche de scène ▾ » d'une scène.
 */
import fs from 'node:fs'
import path from 'node:path'

import { expect, type APIRequestContext, type Page } from '@playwright/test'

import { E2E_MS } from './../timeouts'
import { seedDocumentWithRetry } from './../helpers'

export const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
export const TEMPLATES_DIR = path.join(process.cwd(), 'data', 'templates', 'custom')

/** Supprime d'éventuels fichiers de template e2e laissés par un run interrompu. */
export function deleteTemplateFilesByName(templateName: string): void {
  if (!fs.existsSync(TEMPLATES_DIR)) return
  for (const entry of fs.readdirSync(TEMPLATES_DIR)) {
    if (!entry.endsWith('.json')) continue
    const filePath = path.join(TEMPLATES_DIR, entry)
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { name?: string }
      if (parsed.name === templateName) fs.unlinkSync(filePath)
    } catch {
      // Fichier illisible ou déjà supprimé — on ignore.
    }
  }
}

export function deleteOrphanE2eTemplateFiles(): void {
  if (!fs.existsSync(TEMPLATES_DIR)) return
  for (const entry of fs.readdirSync(TEMPLATES_DIR)) {
    if (!entry.endsWith('.json')) continue
    const filePath = path.join(TEMPLATES_DIR, entry)
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { name?: string }
      if (typeof parsed.name === 'string' && parsed.name.startsWith('Template E2E ')) fs.unlinkSync(filePath)
    } catch {
      // Fichier illisible ou déjà supprimé — on ignore.
    }
  }
}

/** Scène de départ : brief et distribution connus, pour voir ce qu'un template remplace. */
export const SCENE_BRIEF = 'Brief de la scène avant le template.'

export const TEMPLATE_SCENE_DOC = {
  schemaVersion: '1.2.0',
  title: 'Scène templates e2e',
  scene: {
    npcs: [{ name: 'Forgeron e2e', entryId: null }],
    pc: { name: 'Uresaïr', entryId: null },
    place: null,
    brief: SCENE_BRIEF,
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

export async function seedTemplateScene(
  request: APIRequestContext,
  id: string,
  doc: Record<string, unknown> = TEMPLATE_SCENE_DOC,
): Promise<void> {
  await seedDocumentWithRetry(request, API_BASE, id, doc)
}

export async function deleteScene(request: APIRequestContext, id: string): Promise<void> {
  await request.delete(`${API_BASE}/api/v1/documents/${encodeURIComponent(id)}`).catch(() => {})
}

/** Crée un template par l'API (la création par l'interface est couverte par `templates-create`). */
export async function createTemplateViaApi(
  request: APIRequestContext,
  name: string,
  configuration: { instructions?: string; characters?: string[] } = {},
): Promise<string> {
  const created = await request.post(`${API_BASE}/api/v1/templates`, {
    data: {
      name,
      category: 'Confrontation',
      configuration: {
        characters: configuration.characters ?? [],
        locations: [],
        region: '',
        sceneType: 'Generic',
        instructions: configuration.instructions ?? '',
      },
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  return ((await created.json()) as { id: string }).id
}

export async function deleteTemplateViaApi(request: APIRequestContext, id: string | null): Promise<void> {
  if (id) await request.delete(`${API_BASE}/api/v1/templates/${id}`).catch(() => {})
}

/** Profils › Templates : le catalogue de templates. */
export async function openTemplatesSection(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/profils?section=templates')
  await expect(page.getByTestId('templates-section')).toBeVisible({ timeout: E2E_MS.ui })
}

export function templateRow(page: Page, name: string) {
  return page.locator(`[data-testid="template-item"][data-template-name="${name}"]`)
}

/** Choisit un template dans la liste ; son statut, « Éditer » et « Supprimer » sont dans son détail. */
export async function openTemplateDetail(page: Page, name: string) {
  await templateRow(page, name).click()
  const detail = page.locator(`[data-testid="template-detail"][data-template-name="${name}"]`)
  await expect(detail).toBeVisible({ timeout: E2E_MS.short })
  return detail
}

/** Vue Graphe de la scène semée, barre « fiche de scène » prête. */
export async function openTemplateScene(page: Page, id: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/scene?scene=${encodeURIComponent(id)}&vue=graphe`)
  await expect(page.getByTestId('scene-sheet')).toBeVisible({ timeout: E2E_MS.graphLoad })
}

/** Ouvre « fiche de scène ▾ » puis choisit l'entrée. */
export async function chooseSceneSheetEntry(page: Page, label: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: /fiche de scène/ }).click()
  await page.getByRole('menuitem', { name: label }).click()
}

/** Accepte (ou refuse) la confirmation de remplacement d'une fiche déjà remplie. */
export function answerReplaceConfirm(page: Page, accept: boolean): { seen: () => string[] } {
  const messages: string[] = []
  page.on('dialog', (dialog) => {
    messages.push(dialog.message())
    void (accept ? dialog.accept() : dialog.dismiss())
  })
  return { seen: () => messages }
}
