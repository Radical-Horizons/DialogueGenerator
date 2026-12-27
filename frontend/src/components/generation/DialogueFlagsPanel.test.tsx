/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DialogueFlagsPanel } from './DialogueFlagsPanel'
import * as flagsAPI from '../../api/flags'
import { flagCatalogResource } from '../../hooks/useFlagCatalog'
import { useGraphStore } from '../../store/graphStore'

vi.mock('../../api/flags', () => ({
  listFlags: vi.fn(),
}))

describe('DialogueFlagsPanel', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      total: 2,
      flags: [
        {
          id: 'X_BOOL',
          type: 'bool',
          category: 'Event',
          label: 'Bool label',
          defaultValue: 'false',
          tags: [],
          isFavorite: false,
          semanticType: 'bool',
          scope: 'conversationnel',
        },
        {
          id: 'Y_CNT',
          type: 'int',
          category: 'Stat',
          label: 'Counter label',
          defaultValue: '5',
          tags: [],
          isFavorite: false,
          semanticType: 'compteur',
          scope: 'mécanique',
          minValue: 0,
          maxValue: 10,
        },
      ],
    })
    useGraphStore.setState({
      dialogueFlagBindings: [],
    })
  })

  it('charge le catalogue et permet d’ajouter un flag bool', async () => {
    const user = userEvent.setup()
    render(<DialogueFlagsPanel />)

    await waitFor(() => {
      expect(flagsAPI.listFlags).toHaveBeenCalled()
    })

    expect(await screen.findByText('Bool label')).toBeInTheDocument()

    const addButtons = screen.getAllByRole('button', { name: /^Ajouter$/i })
    await user.click(addButtons[0])

    expect(useGraphStore.getState().dialogueFlagBindings).toHaveLength(1)
    expect(useGraphStore.getState().dialogueFlagBindings[0].flagId).toBe('X_BOOL')
  })

  it('affiche une alerte seuil lorsque trop de flags conversationnels', async () => {
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      total: 11,
      flags: Array.from({ length: 11 }, (_, i) => ({
        id: `C${i}`,
        type: 'bool',
        category: 'Event',
        label: `L${i}`,
        defaultValue: 'false',
        tags: [],
        isFavorite: false,
        semanticType: 'bool',
        scope: 'conversationnel',
      })),
    })
    useGraphStore.setState({
      dialogueFlagBindings: Array.from({ length: 11 }, (_, i) => ({
        flagId: `C${i}`,
        type: 'bool' as const,
        initialValue: false,
      })),
    })
    render(<DialogueFlagsPanel />)

    await waitFor(() => {
      expect(flagsAPI.listFlags).toHaveBeenCalled()
    })

    expect(await screen.findByText(/Liaisons « conversationnelles »/)).toBeInTheDocument()
  })

  it('n’affiche qu’une tranche d’un grand catalogue, la recherche mène au reste sans accent', async () => {
    const user = userEvent.setup()
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      total: 200,
      flags: Array.from({ length: 200 }, (_, i) => ({
        id: `Flag_${i}`,
        type: 'bool',
        category: 'Lieu',
        label: i === 199 ? 'Zone Éthérée' : `Lieu ${String(i).padStart(3, '0')}`,
        defaultValue: 'false',
        tags: [],
        isFavorite: false,
        semanticType: 'bool',
      })),
    })
    render(<DialogueFlagsPanel />)

    expect(await screen.findByText(/60 flags affichés sur 200/)).toBeInTheDocument()
    expect(screen.queryByText('Zone Éthérée')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Recherche catalogue flags'), 'etheree')

    expect(screen.getByText('Zone Éthérée')).toBeInTheDocument()
    expect(screen.queryByText(/flags affichés sur/)).not.toBeInTheDocument()
  })

  it('chaque sorte de liaison règle sa valeur initiale, et se retire', async () => {
    const user = userEvent.setup()
    useGraphStore.setState({
      dialogueFlagBindings: [
        { flagId: 'X_BOOL', type: 'bool', initialValue: false },
        { flagId: 'Y_CNT', type: 'compteur', initialValue: 5 },
        { flagId: 'Z_ENUM', type: 'enum', initialValue: 'Paix' },
      ],
    })
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      total: 2,
      flags: [
        {
          id: 'Y_CNT', type: 'int', category: 'Stat', label: 'Counter label', defaultValue: '5', tags: [],
          isFavorite: false, semanticType: 'compteur', minValue: 0, maxValue: 10,
        },
        {
          id: 'Z_ENUM', type: 'string', category: 'Event', label: 'Enum label', defaultValue: 'Paix', tags: [],
          isFavorite: false, semanticType: 'enum', enumValues: ['Paix', 'Guerre'],
        },
      ],
    })
    render(<DialogueFlagsPanel />)
    expect(await screen.findByText('(bornes catalogue [0, 10])')).toBeInTheDocument()

    await user.click(screen.getByLabelText('Valeur initiale bool pour X_BOOL'))
    fireEvent.change(screen.getByLabelText('Valeur initiale compteur pour Y_CNT'), { target: { value: '7' } })
    await user.selectOptions(screen.getByLabelText('Valeur enum pour Z_ENUM'), 'Guerre')
    expect(useGraphStore.getState().dialogueFlagBindings.map((b) => b.initialValue)).toEqual([true, 7, 'Guerre'])

    await user.click(screen.getAllByRole('button', { name: 'Retirer' })[1])
    expect(useGraphStore.getState().dialogueFlagBindings.map((b) => b.flagId)).toEqual(['X_BOOL', 'Z_ENUM'])
  })
})
