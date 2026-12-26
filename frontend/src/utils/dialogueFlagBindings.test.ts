import { expect, it } from 'vitest'
import type { FlagDefinition } from '../types/flags'
import { bindingForFlag } from './dialogueFlagBindings'

const flag = (change: Partial<FlagDefinition>): FlagDefinition => ({
  id: 'F',
  type: 'string',
  category: 'Event',
  label: 'F',
  defaultValue: '',
  tags: [],
  isFavorite: false,
  ...change,
})

it.each([
  ['bool', { defaultValueParsed: true }, true],
  ['bool', {}, false],
  ['compteur', { defaultValueParsed: 5 }, 5],
  ['compteur', { defaultValueParsed: null }, 0],
  ['enum', { enumValues: ['Paix', 'Guerre'], defaultValueParsed: 'Guerre' }, 'Paix'],
  ['enum', { enumValues: [], defaultValueParsed: 'Guerre' }, 'Guerre'],
] as const)('un flag %s %o part à %o', (semanticType, change, initialValue) => {
  expect(bindingForFlag(flag({ semanticType, ...change } as Partial<FlagDefinition>))).toEqual({
    flagId: 'F',
    type: semanticType,
    initialValue,
  })
})

it('un type que le jeu ne lie pas ne donne pas de liaison', () => {
  expect(bindingForFlag(flag({ semanticType: 'unsupported' }))).toBeNull()
  expect(bindingForFlag(flag({ semanticType: null }))).toBeNull()
})
