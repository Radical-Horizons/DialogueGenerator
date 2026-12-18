import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ConditionEditor } from './ConditionEditor'
import { dialogueNodeDataSchema, type DialogueNodeData } from '../../../schemas/nodeEditorSchema'
import * as flagsAPI from '../../../api/flags'
import * as contextAPI from '../../../api/context'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import { useGraphStore } from '../../../store/graphStore'

vi.mock('../../../api/flags', () => ({
  listFlags: vi.fn(),
}))

vi.mock('../../../api/context', () => ({
  listCommunities: vi.fn(),
}))

function TestWrap({ variant, choiceIndex }: { variant: 'node' | 'choice'; choiceIndex?: number }) {
  const form = useForm<DialogueNodeData>({
    resolver: zodResolver(dialogueNodeDataSchema),
    defaultValues: {
      id: 'node-1',
      line: 'Hello',
      choices:
        variant === 'choice'
          ? [{ text: 'Go', targetNode: 'END', choiceId: 'c1' }]
          : [],
    },
  })
  const block = form.watch('visibilityConditions')
  return (
    <FormProvider {...form}>
      <ConditionEditor variant={variant} choiceIndex={choiceIndex} onPendingChange={(p) => pendings.push(p)} />
      <output data-testid="form-block">{JSON.stringify(block ?? null)}</output>
    </FormProvider>
  )
}

const pendings: boolean[] = []

describe('ConditionEditor', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    pendings.length = 0
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({ flags: [], total: 0 })
    vi.mocked(contextAPI.listCommunities).mockResolvedValue({
      communities: [{ name: 'Guilde des Cartographes', data: {} }],
      total: 1,
    })
  })

  it('renders node editor region', async () => {
    render(<TestWrap variant="node" />)
    expect(await screen.findByTestId('condition-editor-node')).toBeTruthy()
  })

  it('renders choice editor region', async () => {
    render(<TestWrap variant="choice" choiceIndex={0} />)
    expect(await screen.findByTestId('condition-editor-choice-0')).toBeTruthy()
  })

  it('affiche la première condition dès le premier clic', async () => {
    const user = userEvent.setup()
    render(<TestWrap variant="node" />)

    await user.click(await screen.findByRole('button', { name: /\+ Condition/i }))

    expect(screen.getByRole('button', { name: /Retirer/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Type condition 1')).toHaveValue('flag_bool')
  })

  it('utilise des selects pour axe réputation et communauté', async () => {
    const user = userEvent.setup()
    render(<TestWrap variant="node" />)

    await user.click(await screen.findByRole('button', { name: /\+ Condition/i }))
    await user.selectOptions(screen.getByLabelText('Type condition 1'), 'reputation')

    expect(screen.getByLabelText('Axe réputation')).toHaveValue('Prestige')
    expect(screen.getByLabelText('Communauté réputation')).toHaveDisplayValue('— communauté —')
    expect(await screen.findByRole('option', { name: 'Guilde des Cartographes' })).toBeInTheDocument()
  })

  it('story 20.19 : flag du catalogue ou du dialogue écrit ; autre flag refusé, non écrit, suggestion au clic', async () => {
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      total: 1,
      flags: [{ id: 'CADRAN_EMPORTE', label: 'Cadran emporté', type: 'bool', category: 'Item', defaultValue: 'false', tags: [], isFavorite: false }],
    })
    useGraphStore.setState({ dialogueFlagBindings: [{ flagId: 'MET_GRISH', type: 'bool', initialValue: false }] })
    render(<TestWrap variant="node" />)
    await act(async () => {
      await flagCatalogResource.ensureLoaded()
    })
    fireEvent.click(await screen.findByRole('button', { name: /\+ Condition/i }))
    const field = screen.getByRole('combobox', { name: 'Flag de la condition' })
    const flagOf = () => (JSON.parse(screen.getByTestId('form-block').textContent ?? 'null') as { items: Array<{ flagId: string }> }).items[0].flagId

    fireEvent.change(field, { target: { value: 'MET_GRISH' } })
    expect(flagOf()).toBe('MET_GRISH')

    // Début d'un flag du catalogue : rien d'écrit, pas encore de refus ; à la sortie, le refus.
    fireEvent.change(field, { target: { value: 'CADRAN_EMP' } })
    expect(flagOf()).toBe('MET_GRISH')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(pendings).toEqual([true])
    fireEvent.blur(field)
    expect(screen.getByRole('alert')).toHaveTextContent(
      "« CADRAN_EMP » n'est ni au catalogue des flags ni dans les flags du dialogue : saisie refusée.",
    )
    fireEvent.click(screen.getByRole('button', { name: 'CADRAN_EMPORTE' }))
    expect(flagOf()).toBe('CADRAN_EMPORTE')
    expect(pendings).toEqual([true, false])

    fireEvent.change(field, { target: { value: 'PORTE_OUVERTE' } })
    expect(screen.getByRole('alert')).toHaveTextContent('« PORTE_OUVERTE »')
    expect(flagOf()).toBe('CADRAN_EMPORTE')
    useGraphStore.setState({ dialogueFlagBindings: [] })
  })
})
