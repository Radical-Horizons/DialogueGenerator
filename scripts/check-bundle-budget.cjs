#!/usr/bin/env node
/**
 * Plafond du JavaScript chargé au premier écran de l'Accueil : le point d'entrée et ses imports
 * statiques, que Vite inscrit tous dans `dist/index.html` (`script` et `modulepreload`).
 *
 * Après `npm --prefix frontend run build` : `npm run check:bundle`.
 */
const fs = require('fs')
const path = require('path')
const { gzipSync } = require('zlib')

/** Mesure du 2026-12-31 (334 Ko, fenêtres de l'Accueil différées) plus 5 %. À remonter seulement pour du code utile dès l'Accueil. */
const MAX_FIRST_SCREEN_KB = 350

const dist = path.join(__dirname, '..', 'frontend', 'dist')
const indexHtml = path.join(dist, 'index.html')
if (!fs.existsSync(indexHtml)) {
  console.error('Build du frontend absent. Lancer : npm --prefix frontend run build')
  process.exit(1)
}

const html = fs.readFileSync(indexHtml, 'utf-8')
const files = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.js)"/g)]
  .map((match) => match[1].replace(/^\//, ''))
  .filter((file) => file.startsWith('assets/'))
if (files.length === 0) {
  console.error(`Aucun fichier JavaScript trouvé dans ${indexHtml} : la mesure est à revoir.`)
  process.exit(1)
}

const kb = (bytes) => (bytes / 1000).toFixed(1).replace('.', ',')
const sizes = files
  .map((file) => ({ file, bytes: gzipSync(fs.readFileSync(path.join(dist, file))).length }))
  .sort((a, b) => b.bytes - a.bytes)
const total = sizes.reduce((sum, { bytes }) => sum + bytes, 0)

for (const { file, bytes } of sizes) console.log(`${kb(bytes).padStart(8)} Ko  ${file}`)
console.log(`Premier écran de l'Accueil : ${kb(total)} Ko gzip, plafond ${MAX_FIRST_SCREEN_KB} Ko.`)

if (total > MAX_FIRST_SCREEN_KB * 1000) {
  console.error(
    [
      `Trop de JavaScript au premier écran : ${kb(total - MAX_FIRST_SCREEN_KB * 1000)} Ko au-dessus du plafond.`,
      "Cause habituelle : un écran, une vue, un tiroir ou une fenêtre importé normalement (`import { X } from`)",
      "depuis un fichier que l'Accueil charge. Le passer par `lazyWithReload` ou `lazyPage`",
      '(frontend/src/utils/lazyWithReload.ts, règle dans .claude/rules/frontend_loading.md).',
      `Si ce code sert vraiment dès l'Accueil, remonter MAX_FIRST_SCREEN_KB dans ${path.relative(process.cwd(), __filename)}.`,
    ].join('\n'),
  )
  process.exit(1)
}
