import { describe, expect, it } from 'vitest'
import { savedDocument, settledHeader } from './savedScene'

const nodes = (line: string) => [{ id: 'START', line }]
const opened = { title: 'Atelier', nodes: nodes('Entre.') }
const sent = { title: 'Atelier', nodes: nodes('Entre donc.'), dialogueFlags: ['porte'] }
const saved = (current: Record<string, unknown> | null, snap: Record<string, unknown> | null = opened) =>
  savedDocument(current, { snap: { document: snap }, payload: { document: sent } } as never)

describe('savedDocument', () => {
  it('rien écrit depuis le départ : la copie envoyée est tenue telle quelle', () => {
    expect(saved(opened)).toBe(sent)
    expect(saved(sent)).toBe(sent)
  })

  it('répliques écrites pendant l’envoi : elles restent, le reste vient de la copie envoyée', () => {
    const written = nodes('Entre vite.')
    expect(saved({ ...opened, nodes: written })).toEqual({ ...sent, nodes: written })
  })

  it('titre changé pendant l’envoi : il reste ; effacé, il ne revient pas', () => {
    expect(saved({ ...opened, title: 'Forge' })).toEqual({ ...sent, title: 'Forge' })
    expect(saved({ nodes: opened.nodes })).not.toHaveProperty('title')
  })

  it('titre et répliques écrits ensemble : les deux restent', () => {
    const written = nodes('Entre vite.')
    expect(saved({ title: 'Forge', nodes: written })).toEqual({ ...sent, title: 'Forge', nodes: written })
  })
})

describe('settledHeader', () => {
  const header = {
    document: opened,
    titleDirty: true,
    dialogueFlagBindings: [],
    flagsDirty: true,
    scene: { lieu: 'forge' },
    sceneDirty: true,
  }
  const settled = (current: Record<string, unknown>, snap: Record<string, unknown> = {}) =>
    settledHeader({ ...header, ...current } as never, { ...header, ...snap } as never)

  it('titre, flags et fiche envoyés et inchangés depuis : plus rien en attente', () => {
    expect(settled({ document: sent })).toEqual({ titleDirty: false, flagsDirty: false, sceneDirty: false })
  })

  it.each([
    ['titre', { document: { ...opened, title: 'Forge' } }, { flagsDirty: false, sceneDirty: false }],
    ['flags', { dialogueFlagBindings: [{ flagId: 'porte' }] }, { titleDirty: false, sceneDirty: false }],
    ['fiche', { scene: { lieu: 'cour' } }, { titleDirty: false, flagsDirty: false }],
  ])('%s changé pendant l’envoi : lui seul reste en attente', (_name, current, expected) => {
    expect(settled(current)).toEqual(expected)
  })

  it('ce qui n’était pas en attente au départ n’est pas soldé : il a pu être écrit depuis', () => {
    expect(settled({}, { titleDirty: false, flagsDirty: false, sceneDirty: false })).toEqual({})
  })
})
