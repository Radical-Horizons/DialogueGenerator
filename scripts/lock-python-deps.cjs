/**
 * Écrit les versions exactes, avec empreintes, des paquets Python :
 *   requirements.txt      → requirements.lock      (production)
 *   requirements-dev.txt  → requirements-dev.lock  (tests, CI, poste de dev)
 *
 * Usage : npm run deps:lock                    après un changement de requirements*.txt
 *         npm run deps:lock -- --upgrade       pour monter toutes les versions permises
 *         npm run deps:lock -- --upgrade-package fastapi
 *
 * Demande `uv` (https://docs.astral.sh/uv/). Un verrou vaut pour Windows et Linux, Python ≥ 3.11.
 */
const { spawnSync } = require('child_process')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const COMMON = [
  '--universal',
  '--python-version',
  '3.11',
  '--generate-hashes',
  '--custom-compile-command',
  'npm run deps:lock',
  '--quiet',
]

function compile(source, lock, extraArgs) {
  const args = ['pip', 'compile', source, '-o', lock, ...COMMON, ...extraArgs]
  const { error, status } = spawnSync('uv', args, { cwd: ROOT, stdio: 'inherit' })
  if (error) {
    console.error(error.code === 'ENOENT' ? 'uv est introuvable : https://docs.astral.sh/uv/' : error.message)
    process.exit(1)
  }
  if (status !== 0) process.exit(status ?? 1)
  console.log(`${lock} écrit`)
}

const userArgs = process.argv.slice(2)
compile('requirements.txt', 'requirements.lock', userArgs)
compile('requirements-dev.txt', 'requirements-dev.lock', ['--constraints', 'requirements.lock', ...userArgs])
