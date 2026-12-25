import { beforeEach, describe, expect, it } from 'vitest'
import { derivedSelector } from './reuseUnchanged'

describe('derivedSelector', () => {
  let computed: number
  let select: (state: { names: string[]; saving: boolean }) => { initial: string }[]
  const names = ['Voknir', 'Grish']

  beforeEach(() => {
    computed = 0
    select = derivedSelector(
      (state) => state.names,
      (read) => {
        computed += 1
        return read.map((name) => ({ initial: name[0] }))
      },
    )
  })

  it('ne recalcule pas quand autre chose change dans le store', () => {
    const first = select({ names, saving: false })
    expect(select({ names, saving: true })).toBe(first)
    expect(computed).toBe(1)
  })

  it('recalcule, et garde la valeur d’avant si son contenu est le même', () => {
    const first = select({ names, saving: false })
    expect(select({ names: ['Valkazer', 'Goran'], saving: false })).toBe(first)
    expect(computed).toBe(2)
  })

  it('rend la nouvelle valeur quand son contenu change', () => {
    select({ names, saving: false })
    expect(select({ names: ['Uresaïr'], saving: false })).toEqual([{ initial: 'U' }])
  })
})
