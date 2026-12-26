/**
 * Tests unitaires pour l'affichage du prompt par sections.
 */
import { describe, it, expect } from 'vitest'
import { parsePromptFromJson } from './promptSections'

describe('parsePromptFromJson', () => {
  it('should parse a valid PromptStructure into PromptSection[]', () => {
    const promptJson: import('../types/prompt').PromptStructure = {
      sections: [
        {
          type: 'system_prompt',
          title: 'System Prompt',
          content: 'You are a helpful assistant.',
          tokenCount: 10
        },
        {
          type: 'context',
          title: 'CONTEXTE GÉNÉRAL DE LA SCÈNE',
          content: '',
          tokenCount: 100,
          categories: [
            {
              type: 'characters',
              title: 'CHARACTERS',
              items: [
                {
                  id: 'PNJ_1',
                  name: 'Akthar-Neth Amatru',
                  metadata: { real_name: 'Akthar-Neth Amatru', element_name: 'Akthar-Neth Amatru' },
                  sections: [
                    {
                      title: 'IDENTITÉ',
                      content: 'Nom: Test Character',
                      tokenCount: 5
                    },
                    {
                      title: 'CARACTÉRISATION',
                      content: 'Désir: Test desire',
                      tokenCount: 5
                    }
                  ],
                  tokenCount: 10
                }
              ],
              tokenCount: 10
            }
          ]
        }
      ],
      metadata: {
        totalTokens: 110,
        generatedAt: '2025-01-01T12:00:00Z',
        organizationMode: 'narrative'
      }
    }

    const result = parsePromptFromJson(promptJson)

    expect(result).toHaveLength(2)
    expect(result[0].title).toBe('System Prompt')
    expect(result[0].content).toBe('You are a helpful assistant.')
    // Les sections de "contexte" sont aplaties: les catégories deviennent des sections top-level
    expect(result[1].title).toBe('CHARACTERS')
    expect(result[1].children).toBeDefined()
    expect(result[1].children).toHaveLength(1)
    expect(result[1].children![0].title).toBe('Akthar-Neth Amatru')
    expect(result[1].children![0].children).toBeDefined()
    expect(result[1].children![0].children).toHaveLength(2)
  })

  it('should return empty array for null input', () => {
    const result = parsePromptFromJson(null)
    expect(result).toEqual([])
  })

  it('should return empty array for undefined input', () => {
    const result = parsePromptFromJson(undefined)
    expect(result).toEqual([])
  })

  it('should handle sections without categories', () => {
    const promptJson: import('../types/prompt').PromptStructure = {
      sections: [
        {
          type: 'instruction',
          title: 'SECTION 3. INSTRUCTIONS',
          content: 'Test instructions',
          tokenCount: 5
        }
      ],
      metadata: {
        totalTokens: 5,
        generatedAt: '2025-01-01T12:00:00Z'
      }
    }

    const result = parsePromptFromJson(promptJson)

    expect(result).toHaveLength(1)
    expect(result[0].title).toBe('SECTION 3. INSTRUCTIONS')
    expect(result[0].content).toBe('Test instructions')
    expect(result[0].children).toBeUndefined()
  })
})
