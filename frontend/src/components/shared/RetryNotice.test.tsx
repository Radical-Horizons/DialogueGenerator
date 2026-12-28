import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RetryNotice } from './RetryNotice'

const button = () => screen.getByRole('button', { name: 'Réessayer' })

describe('RetryNotice', () => {
  it('annonce la phrase et relance au clic', () => {
    const onRetry = vi.fn()
    render(<RetryNotice message="Budget illisible : serveur injoignable." onRetry={onRetry} testId="echec" />)
    expect(screen.getByRole('alert')).toBe(screen.getByTestId('echec'))
    expect(screen.getByRole('alert')).toHaveTextContent('Budget illisible : serveur injoignable.')
    fireEvent.click(button())
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('réessai en cours : le bouton garde le focus et ne relance pas', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<RetryNotice message="Échec." onRetry={onRetry} />)
    button().focus()
    rerender(<RetryNotice message="Échec." onRetry={onRetry} busy />)
    expect(button()).toHaveFocus()
    expect(button()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(button())
    expect(onRetry).not.toHaveBeenCalled()
  })
})
