/** Pendant le réessai, l'échec reste affiché et son bouton garde le focus (story 11.3). */
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RetryNotice } from '../components/shared/RetryNotice'
import { networkFailure } from '../testFixtures/apiErrors'
import { useHeldFailure, useQueryFailure } from './useHeldFailure'

it('tenu pendant la relecture, levé par une réussite, jamais passé à une autre lecture', () => {
  const { result, rerender } = renderHook(
    ({ failure, pending, scope }: { failure: string | null; pending: boolean; scope: string }) =>
      useHeldFailure(failure, pending, scope),
    { initialProps: { failure: null as string | null, pending: true, scope: 'a' } },
  )
  expect(result.current).toBeNull()
  rerender({ failure: 'Panne.', pending: false, scope: 'a' })
  rerender({ failure: null, pending: true, scope: 'a' })
  expect(result.current).toBe('Panne.')
  rerender({ failure: null, pending: true, scope: 'b' })
  expect(result.current).toBeNull()
  rerender({ failure: 'Panne.', pending: false, scope: 'b' })
  rerender({ failure: null, pending: false, scope: 'b' })
  expect(result.current).toBeNull()
})

it('React Query oublie son erreur au réessai : le bouton reste, inactif, avec le focus', async () => {
  const read = vi.fn<() => Promise<string>>().mockRejectedValue(networkFailure())
  function Reading() {
    const query = useQuery({ queryKey: ['x'], queryFn: read, retry: false })
    const failure = useQueryFailure('Liste illisible', query)
    return failure ? (
      <RetryNotice message={failure} onRetry={() => void query.refetch()} busy={query.isFetching} />
    ) : (
      <p>{query.data ?? 'lecture'}</p>
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Reading />
    </QueryClientProvider>,
  )
  const button = await screen.findByRole('button', { name: 'Réessayer' })
  let answer: (value: string) => void = () => undefined
  read.mockReturnValue(new Promise((resolve) => { answer = resolve }))
  button.focus()
  fireEvent.click(button)
  await vi.waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
  expect(button).toHaveFocus()
  expect(screen.getByRole('alert')).toHaveTextContent('Liste illisible : serveur injoignable.')
  fireEvent.click(button)
  expect(read).toHaveBeenCalledTimes(2)
  await act(async () => answer('lue'))
  expect(await screen.findByText('lue')).toBeInTheDocument()
})
