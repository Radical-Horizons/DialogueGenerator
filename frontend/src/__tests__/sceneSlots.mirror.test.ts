/**
 * Miroir des emplacements du lot (story 20.12 lot A) : l'énumérateur serveur
 * (`services/scene_slots.py`) et le parcours du Script (`listOpenSlots`, `scriptCounters`,
 * `shortestScriptPaths`) comptent pareil sur le corpus `tests/fixtures/unity_dialogues/inputs`.
 * Attendus partagés : `tests/fixtures/scene_slot_scopes.json`, relus par `tests/services/test_scene_slots.py`.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { countExpandedBatchNodesForChoices } from '../utils/graphChoiceLabels'
import {
  choiceIsEmpty,
  listOpenSlots,
  readNodes,
  scriptCounters,
  scriptSlotKey,
  shortestScriptPaths,
  type ScriptChoice,
} from '../utils/scriptPath'

const FIXTURES_DIR = resolve(process.cwd(), '..', 'tests', 'fixtures')
const INPUTS_DIR = join(FIXTURES_DIR, 'unity_dialogues', 'inputs')

interface ExpectedScopes {
  raw: number
  reachable: number
  empty: number
  unreached: number
  overlap: number
  by_level: Record<string, number>
  /** `[clé, niveau du parent]` des emplacements atteints, dans l'ordre de `listOpenSlots`. */
  reachable_slots: Array<[string, number]>
}

const EXPECTED = JSON.parse(readFileSync(join(FIXTURES_DIR, 'scene_slot_scopes.json'), 'utf-8')) as Record<
  string,
  ExpectedScopes | string
>
const AGGREGATES = JSON.parse(readFileSync(join(FIXTURES_DIR, 'scene_list_aggregates.json'), 'utf-8')) as Record<
  string,
  { open_slot_count: number } | string
>

function nodesOf(file: string): unknown {
  const raw = JSON.parse(readFileSync(join(INPUTS_DIR, file), 'utf-8').replace(/^\ufeff/, ''))
  return Array.isArray(raw) ? raw : raw?.nodes
}

const INPUTS = readdirSync(INPUTS_DIR).filter((name) => name.endsWith('.json')).sort()

/** Comptes recalculés avec les seules fonctions du Script. */
function frontScopes(rawNodes: unknown): ExpectedScopes {
  const nodes = readNodes(rawNodes)
  const paths = shortestScriptPaths(nodes)
  let empty = 0
  let unreached = 0
  let overlap = 0
  for (const node of nodes) {
    const choices = (Array.isArray(node.choices) ? node.choices : []).filter(
      (choice): choice is ScriptChoice => Boolean(choice) && typeof choice === 'object',
    )
    const reached = paths.has(node.id)
    for (const choice of choices) {
      const open = countExpandedBatchNodesForChoices([choice])
      if (choiceIsEmpty(choice)) empty += open
      if (!reached) unreached += open
      if (!reached && choiceIsEmpty(choice)) overlap += open
    }
  }
  const reachable = listOpenSlots(nodes)
  const byLevel: Record<string, number> = {}
  for (const slot of reachable) {
    const level = String(slot.steps.length - 1)
    byLevel[level] = (byLevel[level] ?? 0) + 1
  }
  return {
    raw: scriptCounters(nodes).openSlots,
    reachable: reachable.length,
    empty,
    unreached,
    overlap,
    by_level: byLevel,
    reachable_slots: reachable.map((slot): [string, number] => [
      scriptSlotKey(slot),
      (paths.get(slot.parentNodeId) ?? []).length,
    ]),
  }
}

describe('emplacements du lot : miroir serveur ↔ front', () => {
  it('chaque entrée du corpus a son attendu', () => {
    expect(Object.keys(EXPECTED).filter((key) => !key.startsWith('_')).sort()).toEqual(INPUTS)
  })

  it.each(INPUTS)('%s', (file) => {
    const nodes = nodesOf(file)
    const expected = EXPECTED[file] as ExpectedScopes
    expect(frontScopes(nodes)).toEqual(expected)
    // Atteintes + jamais atteintes = brut : listOpenSlots couvre exactement les atteintes.
    expect(expected.reachable + expected.unreached).toBe(expected.raw)
    expect(expected.raw).toBe((AGGREGATES[file] as { open_slot_count: number }).open_slot_count)
  })

  it('suite directe, fin voulue et cible absente', () => {
    const { nodes, expected, script_counter: counter } = JSON.parse(readFileSync(join(FIXTURES_DIR, 'scene_slot_cases.json'), 'utf-8'))
    expect(frontScopes(nodes)).toEqual({ ...expected, raw: counter })
  })
})
