import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PromptStructure } from '../../types/prompt'
import { StructuredPromptView } from './StructuredPromptView'

const PROMPT = {
  sections: [
    { type: 'system_prompt', title: 'SECTION 0. CONTRAT', content: 'Réponds en JSON.' },
    {
      type: 'context',
      title: 'SECTION 2A. CONTEXTE',
      content: '',
      categories: [
        {
          type: 'characters',
          title: 'Personnages',
          items: [{ id: 'grish', name: 'Grish', sections: [{ title: 'Identité', content: 'Forgeron itinérant.' }] }],
        },
      ],
    },
  ],
} as unknown as PromptStructure

const toggle = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('StructuredPromptView', () => {
  it('sections repliées au départ, titre sans son numéro ; un clic ouvre la sienne', () => {
    render(<StructuredPromptView prompt="" structuredPrompt={PROMPT} />)
    expect(screen.queryByText('Réponds en JSON.')).not.toBeInTheDocument()
    toggle(/^CONTRAT/)
    expect(screen.getByText('Réponds en JSON.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Grish/ })).not.toBeInTheDocument()
  })

  it('refermer une section referme ses sous-sections', () => {
    render(<StructuredPromptView prompt="" structuredPrompt={PROMPT} />)
    toggle(/^Personnages/)
    toggle(/^Grish/)
    expect(screen.getByText('Forgeron itinérant.')).toBeInTheDocument()
    toggle(/^Personnages/)
    toggle(/^Personnages/)
    expect(screen.getByRole('button', { name: /^Grish/ })).toBeInTheDocument()
    expect(screen.queryByText('Forgeron itinérant.')).not.toBeInTheDocument()
  })
})
