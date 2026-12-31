import { expect, it, vi } from 'vitest'
import apiClient from './client'
import { getServerProblems } from './serverHealth'

it('raisons lues aussi sur un 503 ; corps sans raison : aucune', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: { reasons: ['Base de données indisponible'] } })
  expect(await getServerProblems()).toEqual(['Base de données indisponible'])
  const accepted = get.mock.calls[0][1]?.validateStatus
  expect([200, 503, 500, 404].map((status) => accepted?.(status))).toEqual([true, true, false, false])
  get.mockResolvedValueOnce({ data: '<html>' })
  expect(await getServerProblems()).toEqual([])
})
