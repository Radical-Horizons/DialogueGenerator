import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import type { SceneSheet } from '../utils/sceneSheet'
import { useSceneGeneration, useSceneSheet } from './useSceneSheet'

const node = (id: string, speaker: string) => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker, line: 'Bonjour.', choices: [] },
})

describe('useSceneSheet — fiche déduite', () => {
  beforeEach(() => {
    openScene({ scene: null, nodes: [node('START', 'Voknir'), node('node-a', 'Voknir')] })
  })

  it('un déplacement ne recalcule pas la fiche, un changement de locuteur oui', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useSceneSheet().sheet
    })
    const before = result.current
    const rendersBefore = renders

    act(() => useGraphStore.getState().moveNodes({ 'node-a': { x: 60, y: 30 } }))
    expect(useGraphStore.getState().nodes[1].position).toEqual({ x: 60, y: 30 })
    expect(result.current).toBe(before)
    expect(renders).toBe(rendersBefore)

    act(() => openScene({ nodes: [node('START', 'Uresaïr'), node('node-a', 'Uresaïr')] }))
    expect(result.current).not.toBe(before)
    expect(JSON.stringify(result.current)).toContain('Uresaïr')
  })
})

/** Valeur du hook et nombre de rendus depuis le premier. */
function counted<T>(hook: () => T) {
  let renders = -1
  const { result } = renderHook(() => {
    renders += 1
    return hook()
  })
  return { value: () => result.current, renders: () => renders }
}
const write = (id: string, patch: Record<string, unknown>) =>
  act(() => {
    const current = useGraphStore.getState().nodes.find((n) => n.id === id)
    useGraphStore.getState().updateNode(id, { data: { ...current?.data, ...patch } })
  })

const STORED: SceneSheet = {
  npcs: [{ name: 'Voknir', entryId: null }, { name: 'Grish', entryId: null }],
  pc: { name: 'Vethraak', entryId: null },
  place: null,
  brief: 'Un marché.',
  linkedEntries: [],
}

describe('à la frappe', () => {
  beforeEach(() => {
    openScene({ scene: null, nodes: [node('START', 'Voknir'), node('node-a', 'Voknir')] })
  })

  it('fiche déduite : inchangée, jusqu’à la réplique qui nomme le PJ', () => {
    const sheet = counted(() => useSceneSheet().sheet)

    write('START', { line: 'Bonjour à vous.' })
    expect(sheet.renders()).toBe(0)

    write('START', { line: 'Bonjour, Vethraak.' })
    expect(sheet.value().pc?.name).toBe('Vethraak')
  })

  it('fiche enregistrée : suit ses corrections, jamais le texte', () => {
    useGraphStore.setState({ scene: STORED })
    const sheet = counted(() => useSceneSheet())

    write('START', { line: 'Bonjour, Uresaïr.' })
    expect(sheet.renders()).toBe(0)

    act(() => useGraphStore.getState().updateScene((current) => ({ ...current, brief: 'Un vol.' })))
    expect(sheet.value()).toMatchObject({ sheet: { brief: 'Un vol.' }, isDeduced: false })
  })

  it('génération : la même tant que le locuteur du parent ne change pas', () => {
    useGraphStore.setState({ scene: STORED })
    const generation = counted(() => useSceneGeneration('node-a'))
    expect(generation.value().npcSpeakerId).toBe('Voknir')

    write('node-a', { line: 'Bonjour à vous.' })
    expect(generation.renders()).toBe(0)

    write('node-a', { speaker: 'Grish' })
    expect(generation.value().npcSpeakerId).toBe('Grish')
  })
})
