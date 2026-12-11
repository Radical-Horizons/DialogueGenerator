/**
 * Miroir des comptes de l'Accueil (story 20.26 lot A, A6) : le listing serveur
 * (`count_scene_aggregates`) et le front (`scriptCounters`) rendent les mêmes valeurs sur le
 * corpus `tests/fixtures/unity_dialogues/inputs`. Attendus partagés :
 * `tests/fixtures/scene_list_aggregates.json`, lus aussi par `tests/services/test_scene_list_aggregates.py`.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { readNodes, scriptCounters } from '../utils/scriptPath'

const FIXTURES_DIR = resolve(process.cwd(), '..', 'tests', 'fixtures')
const INPUTS_DIR = join(FIXTURES_DIR, 'unity_dialogues', 'inputs')

interface Expected {
  pending_count: number
  open_slot_count: number
  empty_choice_count: number
}

const EXPECTED = JSON.parse(readFileSync(join(FIXTURES_DIR, 'scene_list_aggregates.json'), 'utf-8')) as Record<
  string,
  Expected | string
>

function nodesOf(file: string): unknown {
  const raw = JSON.parse(readFileSync(join(INPUTS_DIR, file), 'utf-8').replace(/^\ufeff/, ''))
  return Array.isArray(raw) ? raw : raw?.nodes
}

const INPUTS = readdirSync(INPUTS_DIR).filter((name) => name.endsWith('.json')).sort()

describe('comptes de l’Accueil : miroir serveur ↔ front', () => {
  it('chaque entrée du corpus a son attendu', () => {
    expect(Object.keys(EXPECTED).filter((key) => !key.startsWith('_')).sort()).toEqual(INPUTS)
  })

  it.each(INPUTS)('%s', (file) => {
    const nodes = nodesOf(file)
    const counters = scriptCounters(nodes)
    const pending = readNodes(nodes).filter((node) => node.status === 'pending').length
    expect({
      pending_count: pending,
      open_slot_count: counters.openSlots,
      empty_choice_count: counters.emptyResponses,
    }).toEqual(EXPECTED[file])
  })
})
