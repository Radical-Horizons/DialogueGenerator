import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContextUniqueFields } from './ContextUniqueFields'

function Harness() {
  const [selected, setSelected] = useState<string[]>([])
  const toggle = (path: string) =>
    setSelected((paths) => (paths.includes(path) ? paths.filter((known) => known !== path) : [...paths, path]))
  return (
    <ContextUniqueFields
      fieldsByItem={{ Uresaïr: { 'Secret.Pacte': 'Pacte' } }}
      selectedFields={selected}
      onToggle={toggle}
    />
  )
}

describe('ContextUniqueFields', () => {
  it('se coche par sa case comme par son libellé', async () => {
    render(<Harness />)
    const box = screen.getByRole('checkbox', { name: /Pacte/ })

    await userEvent.click(box)
    expect(box).toBeChecked()

    await userEvent.click(screen.getByText('Pacte'))
    expect(box).not.toBeChecked()
  })
})
