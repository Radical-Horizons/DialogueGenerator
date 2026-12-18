import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { TraitRequirementsEditor, type TraitRequirementValue } from './TraitRequirementsEditor'
import * as traitCatalogAPI from '../../api/traitCatalog'
import { traitCatalogResource } from '../../hooks/useTraitCatalog'

vi.mock('../../api/traitCatalog', () => ({
  getTraitCatalog: vi.fn(),
}))

function StatefulEditor() {
  const [value, setValue] = useState<TraitRequirementValue[] | undefined>(undefined)

  return (
    <TraitRequirementsEditor
      idPrefix="trait-test"
      value={value}
      onChange={setValue}
    />
  )
}

describe('TraitRequirementsEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    traitCatalogResource.reset()
    // Les traits viennent du catalogue des traits, plus de celui des flags (story 20.19).
    vi.mocked(traitCatalogAPI.getTraitCatalog).mockResolvedValue({
      traits: [{ label: 'Autoritaire', aliases: [], axis: 'Conciliante_Autoritaire', sphere: 'Caractère', pole: 'negative' }],
    })
  })

  it('edits trait requirements with a searchable trait field and numeric value', async () => {
    const user = userEvent.setup()

    render(<StatefulEditor />)

    await user.click(screen.getByRole('button', { name: /ajouter un trait requis/i }))

    const traitInput = screen.getByPlaceholderText(/rechercher ou saisir un trait/i)
    await user.type(traitInput, 'Autoritaire')

    const minimumInput = screen.getByRole('spinbutton')
    await user.clear(minimumInput)
    await user.type(minimumInput, '5')

    expect(traitInput).toHaveValue('Autoritaire')
    expect(minimumInput).toHaveValue(5)
    await waitFor(() => {
      expect(traitCatalogAPI.getTraitCatalog).toHaveBeenCalled()
    })
  })
})
