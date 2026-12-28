// @vitest-environment node
/** Une définition changée dans l'app sans l'être dans le guide (ou l'inverse) échoue ici (story 11.3). */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HELP_TERMS } from './helpTerms'

interface Section {
  title: string
  text: string
}

/** Règles d'ancre de `services/help_guides.py` : sans accent, tirets, ou `{#ancre}` écrit au titre. */
function slugOf(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const plain = (markdown: string): string =>
  markdown
    .replace(/\*\*/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')

function sectionsOf(guide: string): Map<string, Section> {
  const markdown = readFileSync(resolve(__dirname, `../../../docs/guides/auteur/${guide}.md`), 'utf-8')
  const sections = new Map<string, Section>()
  for (const part of markdown.split(/^## /m).slice(1)) {
    const [heading, ...body] = part.split('\n')
    const explicit = heading.trim().match(/^(.*?)\s*\{#([a-z0-9-]+)\}$/)
    const title = explicit ? explicit[1] : heading.trim()
    sections.set(explicit ? explicit[2] : slugOf(title), { title, text: plain(body.join('\n')) })
  }
  return sections
}

describe('définitions et guides', () => {
  it.each(Object.entries(HELP_TERMS))('%s : ancre, titre et définition mot pour mot', (_id, term) => {
    const section = sectionsOf(term.guide).get(term.section)
    expect(section, `section ${term.guide}#${term.section} absente du guide`).toBeDefined()
    expect(section?.title).toBe(term.sectionTitle)
    expect(section?.text).toContain(term.definition)
  })
})
