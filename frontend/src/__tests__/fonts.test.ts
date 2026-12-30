/**
 * `font-synthesis: none` (`index.css`) : sans fichier italique chargé, une didascalie demandée en
 * italique s'affiche droite, sans rien signaler.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(__dirname, '../fonts.css'), 'utf-8')

describe('polices servies par l’application', () => {
  it.each(['instrument-sans', 'instrument-serif'])('%s : romain et italique', (family) => {
    expect(css).toContain(`@import '@fontsource/${family}/400.css';`)
    expect(css).toContain(`@import '@fontsource/${family}/400-italic.css';`)
  })
})
