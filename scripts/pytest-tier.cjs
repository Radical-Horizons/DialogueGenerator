/**
 * Lance pytest avec un marqueur de tier (évite les problèmes de quoting sous Windows
 * quand node scripts/getPythonPath.js reçoit -m "p0 and not integration").
 *
 * Usage (racine repo) : node scripts/pytest-tier.cjs <smoke|fast|full> [--parts N] [args supplémentaires pour pytest...]
 *
 * `--parts N` répartit les fichiers entre N processus simultanés, chacun avec son dossier de
 * logs (`PYTEST_PART`, lu par tests/conftest.py). Sortie de chaque part : tmp/pytest-part-<i>.txt.
 */
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const getPythonPath = require('./getPythonPath.js')

const ROOT = path.join(__dirname, '..')
/** Code de sortie de pytest quand le marqueur écarte tous les tests d'une part. */
const NO_TESTS_COLLECTED = 5

const markerByTier = {
  smoke: 'p0 and not integration',
  fast: 'not slow',
  full: null,
}

/** Fichiers de tests, comme pytest les découvre (`norecursedirs = manual`). */
function listTestFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      return ['manual', 'fixtures', '__pycache__'].includes(entry.name) ? [] : listTestFiles(full)
    }
    return /^test_.*\.py$|_test\.py$/.test(entry.name)
      ? [{ file: path.relative(ROOT, full), size: fs.statSync(full).size }]
      : []
  })
}

/** Répartit les fichiers, du plus gros au plus petit, dans la part la moins chargée. */
function splitFiles(files, partCount) {
  const parts = Array.from({ length: partCount }, () => ({ files: [], size: 0 }))
  for (const { file, size } of [...files].sort((a, b) => b.size - a.size)) {
    const lightest = parts.reduce((min, part) => (part.size < min.size ? part : min))
    lightest.files.push(file)
    lightest.size += size
  }
  return parts.map((part) => part.files.sort()).filter((list) => list.length > 0)
}

function runPart(pythonPath, files, index, commonArgs) {
  const outputPath = path.join(ROOT, 'tmp', `pytest-part-${index}.txt`)
  const output = fs.openSync(outputPath, 'w')
  return new Promise((resolve) => {
    const child = spawn(pythonPath, ['-m', 'pytest', ...files, ...commonArgs], {
      cwd: ROOT,
      stdio: ['ignore', output, output],
      env: { ...process.env, PYTEST_PART: String(index), PYTHONUNBUFFERED: '1' },
    })
    child.on('close', (code) => {
      fs.closeSync(output)
      const lines = fs.readFileSync(outputPath, 'utf8').split(/\r?\n/)
      const failures = lines.filter((line) => /^(FAILED|ERROR) /.test(line))
      const summary = lines.filter((line) => /\bin \d+[\d.:]*s?\b/.test(line)).pop() ?? 'aucun résumé'
      console.log(`part ${index} : ${summary.replace(/^=+ | =+$/g, '')}`)
      failures.forEach((line) => console.log(`  ${line}`))
      resolve(code === NO_TESTS_COLLECTED ? 0 : code ?? 1)
    })
  })
}

async function main() {
  const tier = process.argv[2] || 'full'
  const extra = process.argv.slice(3)
  const marker = markerByTier[tier]
  if (marker === undefined) {
    console.error(`Tier inconnu: ${tier}. Utiliser: smoke | fast | full`)
    return 2
  }

  let partCount = 1
  const partsIndex = extra.indexOf('--parts')
  if (partsIndex !== -1) {
    partCount = Number(extra.splice(partsIndex, 2)[1])
    if (!Number.isInteger(partCount) || partCount < 1) {
      console.error('--parts attend un entier positif')
      return 2
    }
  }

  const pythonPath = getPythonPath()
  const commonArgs = ['--tb', 'short', ...(marker ? ['-m', marker] : []), ...extra]
  if (partCount === 1) {
    const result = spawnSync(pythonPath, ['-m', 'pytest', 'tests/', ...commonArgs], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env,
      shell: false,
    })
    return result.status === null ? 1 : result.status
  }

  fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true })
  const parts = splitFiles(listTestFiles(path.join(ROOT, 'tests')), partCount)
  const codes = await Promise.all(
    parts.map((files, index) => runPart(pythonPath, files, index + 1, commonArgs)),
  )
  return codes.find((code) => code !== 0) ?? 0
}

main().then((code) => process.exit(code))
