import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(__dirname, 'interactions.css'), 'utf-8')

describe('interactions.css', () => {
  // `button:hover:not(:disabled)` d'index.css est plus précis que `.dg-list-row[data-selected]` seul.
  it('une ligne retenue garde sa teinte au survol', () => {
    const rule = /([^{}]*)\{\s*background-color: var\(--dg-accent-selected-bg\);/.exec(css)?.[1] ?? ''
    expect(rule).toContain(".dg-list-row[data-selected='true'],")
    expect(rule).toContain(".dg-list-row[data-selected='true']:hover:not(:disabled)")
  })
})
