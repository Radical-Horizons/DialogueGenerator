import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'

import * as flagsAPI from '../../../api/flags'
import * as contextAPI from '../../../api/context'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import { useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import { networkFailure } from '../../../testFixtures/apiErrors'
import type { DialogueNodeData } from '../../../types/dialogueNode'
import { AnchoredMechanicsPopover } from '../../scene/mechanics/AnchoredMechanicsPopover'
import { EffectEditor } from './EffectEditor'

vi.mock('../../../api/flags', () => ({
  listFlags: vi.fn(),
}))

vi.mock('../../../api/context', () => ({
  listCommunities: vi.fn(),
}))

function Wrap({ choiceEffects }: { choiceEffects?: DialogueNodeData['choices'] }) {
  const form = useForm<DialogueNodeData>({
    defaultValues: {
      id: 'node-1',
      line: 'Hello',
      choices: choiceEffects ?? [{ text: 'Ok', choiceId: 'c1', targetNode: 'END', choiceEffects: [] }],
    },
  })
  return (
    <FormProvider {...form}>
      <EffectEditor choiceIndex={0} />
    </FormProvider>
  )
}

describe('EffectEditor', () => {
  beforeEach(() => {
    flagCatalogResource.reset()
    useSceneCatalogStore.setState({ communities: [], loadedRevision: null, failures: {} })
    vi.mocked(contextAPI.listCommunities).mockClear()
    vi.mocked(contextAPI.listCommunities).mockResolvedValue({
      communities: [{ name: 'Guilde des Cartographes', data: {} }],
      total: 1,
    })
  })

  it('affiche la zone effets et charge le catalogue flags', async () => {
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      flags: [
        {
          id: 'F_BOOL',
          type: 'bool',
          semanticType: 'bool',
          category: 't',
          label: 'l',
          defaultValue: 'false',
          tags: [],
          isFavorite: false,
        },
      ],
      total: 1,
    })

    render(<Wrap />)

    expect(await screen.findByTestId('effect-editor-0')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Effets déclenchés/i })).toBeTruthy()
    expect(vi.mocked(flagsAPI.listFlags)).toHaveBeenCalled()
  })

  it('affiche un aperçu concaténé lorsque choiceEffects est prérempli', async () => {
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({ flags: [], total: 0 })

    render(
      <Wrap
        choiceEffects={[
          {
            text: 'Go',
            choiceId: 'c1',
            choiceEffects: [{ kind: 'set_bool', flagId: 'FLAG_X', value: true }],
          },
        ]}
      />,
    )

    expect(await screen.findByText(/Aperçu/i)).toBeTruthy()
    expect(screen.getByText(/FLAG_X = true/)).toBeTruthy()
  })

  it('utilise des selects pour les effets de réputation', async () => {
    const user = userEvent.setup()
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({ flags: [], total: 0 })

    render(<Wrap />)

    await user.selectOptions(await screen.findByLabelText('Ajouter un effet'), 'reputation_delta')

    expect(screen.getByLabelText('Axe réputation effet')).toHaveValue('Prestige')
    expect(screen.getByLabelText('Communauté réputation effet')).toHaveDisplayValue('— communauté —')
    expect(await screen.findByRole('option', { name: 'Guilde des Cartographes' })).toBeInTheDocument()
  })

  it('communautés non lues : la communauté écrite reste lisible, l’échec se réessaie', async () => {
    const user = userEvent.setup()
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({ flags: [], total: 0 })
    vi.mocked(contextAPI.listCommunities).mockRejectedValueOnce(networkFailure())
    render(
      <Wrap
        choiceEffects={[
          {
            text: 'Go',
            choiceId: 'c1',
            choiceEffects: [{ kind: 'reputation_delta', axisId: 'Prestige', factionId: 'Kurgarru', delta: 1 }],
          },
        ]}
      />,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Fiches du GDD non chargées (communautés) : serveur injoignable.',
    )
    expect(screen.getByLabelText('Communauté réputation effet')).toHaveDisplayValue('Kurgarru')
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('option', { name: 'Guilde des Cartographes' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('« Réessayer » réussi : le bouton disparaît, le focus reste dans le popover', async () => {
    const user = userEvent.setup()
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({ flags: [], total: 0 })
    vi.mocked(contextAPI.listCommunities).mockRejectedValueOnce(networkFailure())
    const anchor = document.body.appendChild(document.createElement('button'))
    render(
      <AnchoredMechanicsPopover
        label="Mécaniques de la réponse"
        testId="popover"
        title="Mécaniques"
        footer=""
        footerTestId="footer"
        getAnchorElement={() => anchor}
        isInsideOwner={() => false}
        onClose={() => {}}
      >
        <Wrap
          choiceEffects={[
            {
              text: 'Go',
              choiceId: 'c1',
              choiceEffects: [{ kind: 'reputation_delta', axisId: 'Prestige', factionId: 'Kurgarru', delta: 1 }],
            },
          ]}
        />
      </AnchoredMechanicsPopover>,
    )

    await user.click(await screen.findByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull())
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
    anchor.remove()
  })

  it('ne propose que les flags de la nature de l’effet et n’écrit qu’un flag connu', async () => {
    const user = userEvent.setup()
    const flag = (id: string, semanticType: 'bool' | 'enum', enumValues?: string[]) => ({
      id,
      type: semanticType === 'enum' ? ('string' as const) : ('bool' as const),
      semanticType,
      category: 't',
      label: id,
      defaultValue: '',
      tags: [],
      isFavorite: false,
      enumValues,
    })
    vi.mocked(flagsAPI.listFlags).mockResolvedValue({
      flags: [flag('PORTE_OUVERTE', 'bool'), flag('Flag_lieu_krypte_acces', 'enum', ['FERMÉ', 'OUVERT'])],
      total: 2,
    })
    render(<Wrap />)
    await user.selectOptions(await screen.findByLabelText('Ajouter un effet'), 'set_enum')
    const field = await screen.findByLabelText("Flag de l'effet")
    await waitFor(() => expect(document.querySelectorAll('datalist option')).toHaveLength(1))

    await user.type(field, 'PORTE_OUVERTE')
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent(
      '« PORTE_OUVERTE » est un flag vrai ou faux, il faut ici un flag à états.',
    )

    await user.clear(field)
    await user.type(field, 'flag_lieu_krypte_acces')
    await user.tab()

    expect(await screen.findByText(/Flag_lieu_krypte_acces → FERMÉ/)).toBeInTheDocument()
  })
})
