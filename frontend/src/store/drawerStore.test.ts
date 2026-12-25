/** Tiroir ouvert : un seul état, un droit par sorte. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drawerNodeId, useDrawerStore, type DrawerKind } from './drawerStore'

const store = () => useDrawerStore.getState()
const allow = (...kinds: DrawerKind[]) => kinds.forEach((kind) => store().setAllowed(kind, true))

describe('drawerStore', () => {
  beforeEach(() => {
    for (const kind of ['context', 'lot', 'discussion', 'ask', 'versions', 'binder'] as const) store().setAllowed(kind, false)
  })

  it('remplacer un tiroir : un seul changement d’état, jamais « aucun » entre les deux', () => {
    allow('context', 'discussion')
    store().openDrawer({ kind: 'context' })
    const seen = vi.fn()
    const stop = useDrawerStore.subscribe((state) => seen(state.open))
    store().openDrawer({ kind: 'discussion', nodeId: 'START' })
    stop()
    expect(seen.mock.calls).toEqual([[{ kind: 'discussion', nodeId: 'START' }]])
  })

  it('sorte non permise : refusée, le tiroir ouvert reste', () => {
    allow('context')
    store().openDrawer({ kind: 'context' })
    expect(store().openDrawer({ kind: 'lot' })).toBe(false)
    store().toggleDrawer({ kind: 'lot' })
    expect(store().open).toEqual({ kind: 'context' })
  })

  it('droit retiré : ferme ce tiroir seulement, et il ne revient pas avec le droit', () => {
    allow('context', 'lot')
    store().openDrawer({ kind: 'lot' })
    store().setAllowed('context', false)
    expect(store().open).toEqual({ kind: 'lot' })
    store().setAllowed('lot', false)
    store().setAllowed('lot', true)
    expect(store().open).toBeNull()
  })

  it('fermer une sorte ne ferme pas celle qui l’a remplacée', () => {
    allow('versions', 'ask')
    store().openDrawer({ kind: 'versions', nodeId: null })
    store().openDrawer({ kind: 'ask' })
    store().closeDrawer('versions')
    expect(store().open).toEqual({ kind: 'ask' })
    store().closeDrawer()
    expect(store().open).toBeNull()
  })

  it('basculer : referme la même cible, passe d’une réplique à une autre et à la scène entière', () => {
    allow('versions')
    store().toggleDrawer({ kind: 'versions', nodeId: 'START' })
    store().toggleDrawer({ kind: 'versions', nodeId: 'node-b' })
    expect(drawerNodeId(store(), 'versions')).toBe('node-b')
    expect(drawerNodeId(store(), 'discussion')).toBeNull()
    store().toggleDrawer({ kind: 'versions', nodeId: null })
    expect(store().open).toEqual({ kind: 'versions', nodeId: null })
    store().toggleDrawer({ kind: 'versions', nodeId: null })
    expect(store().open).toBeNull()
  })
})
