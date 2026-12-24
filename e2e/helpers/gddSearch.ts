/** Recherche dans le GDD d'une scène (stories 15.4 à 15.6) : scène, espèces du vrai GDD, tiroir, modèle joué. */
import { rm, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { E2E_MS } from '../timeouts'

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
/** Même fichier que `DUMMY_TOOL_SCRIPT` dans `playwright.config.ts`. */
const SCRIPT_FILE = path.resolve(__dirname, '..', '..', 'tmp', 'e2e-search-script.json')

export const sceneDoc = (title: string) => ({
  schemaVersion: '1.2.0',
  title,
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
})

export interface Species {
  name: string
  id: string
}

export interface SectionedSpecies extends Species {
  /** Section envoyée par la recherche, et une autre, que seule la fiche entière porte. */
  sent: { key: string; text: string }
  other: { key: string; text: string }
}

/** Les plus courtes espèces dont au moins deux sections portent un passage qu'aucune autre n'a. */
export async function sectionedSpecies(request: APIRequestContext, wanted: number): Promise<SectionedSpecies[]> {
  const res = await request.get(`${API_BASE}/api/v1/context/species`)
  const { species } = (await res.json()) as { species: Array<{ name: string; data?: Record<string, unknown> }> }
  const texts = species.map(({ data }) => JSON.stringify(data?.sections ?? {}))
  const found = species.flatMap(({ name, data }, index) => {
    const id = data?.notion_page_id
    if (typeof id !== 'string') return []
    const probes = Object.entries((data?.sections ?? {}) as Record<string, unknown>).flatMap(([key, value]) => {
      const passages = String(value).match(/\p{L}[\p{L} ,']{24,}/gu) ?? []
      const text = passages.map((passage) => passage.trim()).find((passage) => {
        const holders = texts.filter((other) => other.includes(passage))
        return holders.length === 1 && holders[0].split(passage).length === 2
      })
      return text ? [{ key, text }] : []
    })
    return probes.length >= 2 ? [{ name, id, sent: probes[0], other: probes[1], size: texts[index].length }] : []
  })
  if (found.length < wanted) throw new Error(`${found.length} espèces à sections au GDD du serveur e2e, ${wanted} voulues`)
  return found.sort((a, b) => a.size - b.size).slice(0, wanted)
}

export async function openDrawer(page: Page) {
  const context = page.getByTestId('scene-context-count')
  await expect(context).toBeVisible({ timeout: E2E_MS.graphLoad })
  await context.click()
  const drawer = page.getByRole('dialog', { name: 'Contexte de génération' })
  await expect(drawer).toBeVisible()
  return drawer
}

/**
 * Ce que le modèle de recherche joué rendra : il lit le GDD par un outil, puis choisit la section
 * `sent` de chaque espèce. Le serveur relit le fichier à chaque tour.
 */
export async function playSearch(species: SectionedSpecies[], proof: string): Promise<void> {
  const elements = species.map(({ id, sent }) => ({
    id,
    mode: 'excerpt',
    include_sections: ['Nom', `sections.${sent.key}`],
    exclude_sections: [],
    sections_reason: null,
    reason: 'mentioned_explicitly',
    proof,
  }))
  await mkdir(path.dirname(SCRIPT_FILE), { recursive: true })
  await writeFile(SCRIPT_FILE, JSON.stringify([[['count', {}]], [['submit_selection', { elements }]]]), 'utf-8')
}

/** Sans fichier, le client factice refuse la recherche, comme les autres specs l'attendent. */
export async function forgetPlayedSearch(): Promise<void> {
  await rm(SCRIPT_FILE, { force: true })
}
