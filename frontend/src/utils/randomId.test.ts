import { expect, it } from 'vitest'
import { randomHex, randomUuid } from './randomId'

it('randomUuid : un UUID v4, jamais le même', () => {
  const ids = Array.from({ length: 200 }, randomUuid)
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)
  expect(new Set(ids).size).toBe(ids.length)
})

it('randomHex : deux chiffres par octet', () => {
  expect(randomHex(4)).toMatch(/^[0-9a-f]{8}$/)
})
