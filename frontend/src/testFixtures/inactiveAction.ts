import { fireEvent, screen } from '@testing-library/react'
import { expect } from 'vitest'

/** Le contrôle est inactif, atteignable au clavier, décrit par sa raison, et un clic ne montre qu'elle. */
export function expectInactive(control: HTMLElement, reason: string): void {
  expect(control).toHaveAttribute('aria-disabled', 'true')
  expect(control).not.toHaveAttribute('disabled')
  expect(control).toHaveAccessibleDescription(expect.stringContaining(reason))
  fireEvent.click(control)
  expect(screen.getByTestId('inactive-reason')).toHaveTextContent(reason)
  fireEvent.pointerDown(document.body)
  expect(screen.queryByTestId('inactive-reason')).toBeNull()
}
