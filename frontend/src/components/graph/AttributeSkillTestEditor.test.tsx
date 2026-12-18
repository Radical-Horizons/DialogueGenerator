/**
 * Story 20.19 : à la sortie d'un sous-champ, une partie connue prend son id du catalogue et une
 * partie inconnue perd au moins ses espaces (les hôtes historiques écrivent chaque saisie).
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { skillCheckCatalogResource } from '../../hooks/useSkillCheckCatalog'
import { AttributeSkillTestEditor } from './AttributeSkillTestEditor'

vi.mock('../../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({
    attributes: [{ id: 'Puissance', label: 'Puissance' }],
    skills: [{ id: 'ArmesdePoing', label: 'Armes de Poing' }],
  }),
}))

const writes: Array<string | undefined> = []

function Host() {
  const [value, setValue] = useState<string | undefined>(undefined)
  return (
    <AttributeSkillTestEditor
      value={value}
      onChange={(next) => {
        writes.push(next)
        setValue(next)
      }}
    />
  )
}

describe('AttributeSkillTestEditor — sortie de champ (story 20.19)', () => {
  beforeAll(async () => {
    await skillCheckCatalogResource.ensureLoaded()
  })

  it('connue : id du catalogue ; inconnue : sans espaces, refus affiché', async () => {
    render(<Host />)
    await act(async () => {})
    const attribute = screen.getByLabelText('Caractéristique')
    const skill = screen.getByLabelText('Compétence')
    fireEvent.change(attribute, { target: { value: 'puissance' } })
    fireEvent.focusOut(attribute)
    expect(writes.at(-1)).toMatch(/^Puissance\+/)
    fireEvent.change(skill, { target: { value: 'Armes de Poingg' } })
    fireEvent.focusOut(skill)
    expect(writes.at(-1)).toBe('Puissance+ArmesdePoingg:')
    expect(skill).toHaveValue('ArmesdePoingg')
    expect(screen.getByTestId('catalog-refusal')).toBeInTheDocument()
    fireEvent.change(skill, { target: { value: 'armes de poing' } })
    fireEvent.focusOut(skill)
    expect(writes.at(-1)).toBe('Puissance+ArmesdePoing:')
  })
})
