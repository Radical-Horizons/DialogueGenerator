import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { ConditionEditor } from './ConditionEditor'
import type { DialogueNodeData } from '../../../types/dialogueNode'
import * as flagsAPI from '../../../api/flags'
import * as contextAPI from '../../../api/context'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import { useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import { networkFailure } from '../../../testFixtures/apiErrors'
import { useGddRevisionStore } from '../../../store/gddRevisionStore'
import { useGraphStore } from '../../../store/graphStore'

vi.mock('../../../api/flags', () => ({
  listFlags: vi.fn(),
}))

vi.mock('../../../api/context', () => ({
  listCommunities: vi.fn(),
}))

function TestWrap({ variant, choiceIndex }: { variant: 'node' | 'choice'; choiceIndex?: number }) {
  const form = useForm<DialogueNodeData>({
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
    useSceneCatalogStore.setState({ communities: [], loadedRevision: null, failures: {} })
    vi.mocked(contextAPI.listCommunities).mockClear()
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
    expect(screen.getByLabelText('Type de la condition 1')).toHaveValue('flag_bool')
  })

  it('utilise des selects pour axe réputation et communauté', async () => {
    const user = userEvent.setup()
    render(<TestWrap variant="node" />)

    await user.click(await screen.findByRole('button', { name: /\+ Condition/i }))
    await user.selectOptions(screen.getByLabelText('Type de la condition 1'), 'reputation')

    expect(screen.getByText(/^Résumé/)).toHaveTextContent('Prestige')
    expect(screen.getByLabelText('Axe de réputation')).toHaveValue('Prestige')
    expect(screen.getByLabelText('Communauté de la réputation')).toHaveDisplayValue('— communauté —')
    expect(await screen.findByRole('option', { name: 'Guilde des Cartographes' })).toBeInTheDocument()
  })

  it('communautés déjà lues par la scène : aucune requête à l’ouverture', async () => {
    const user = userEvent.setup()
    useSceneCatalogStore.setState({
      communities: [{ name: 'Kurgarru' }],
      loadedRevision: useGddRevisionStore.getState().revision,
    })
    render(<TestWrap variant="node" />)
    await user.click(await screen.findByRole('button', { name: /\+ Condition/i }))
    await user.selectOptions(screen.getByLabelText('Type de la condition 1'), 'reputation')

    expect(screen.getByRole('option', { name: 'Kurgarru' })).toBeInTheDocument()
    expect(contextAPI.listCommunities).not.toHaveBeenCalled()
  })

  it('communautés non lues : un seul message, « Réessayer » remplit la liste', async () => {
    const user = userEvent.setup()
    vi.mocked(contextAPI.listCommunities).mockRejectedValue(networkFailure())
    render(<TestWrap variant="node" />)
    for (const row of [1, 2]) {
      await user.click(await screen.findByRole('button', { name: /\+ Condition/i }))
      await user.selectOptions(screen.getByLabelText(`Type de la condition ${row}`), 'reputation')
    }

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('Fiches du GDD non chargées (communautés) : serveur injoignable.')
    vi.mocked(contextAPI.listCommunities).mockResolvedValue({
      communities: [{ name: 'Guilde des Cartographes', data: {} }],
      total: 1,
    })
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findAllByRole('option', { name: 'Guilde des Cartographes' })).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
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
      "« CADRAN_EMP » n'est ni au catalogue des flags ni dans les flags de la scène : saisie refusée.",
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
