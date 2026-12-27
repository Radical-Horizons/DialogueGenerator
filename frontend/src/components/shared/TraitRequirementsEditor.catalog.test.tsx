/**
 * Story 20.19 (R21) : les traits requis viennent du catalogue des traits. Une saisie connue (ou un
 * alias de genre) s'écrit sous le libellé du catalogue ; une saisie inconnue reste dans la rangée,
 * n'est pas écrite, et sa raison s'affiche avec la suggestion la plus proche.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as traitCatalogAPI from '../../api/traitCatalog'
import { traitCatalogResource } from '../../hooks/useTraitCatalog'
import { TraitRequirementsEditor, type TraitRequirementValue } from './TraitRequirementsEditor'
import { networkFailure } from '../../testFixtures/apiErrors'

vi.mock('../../api/traitCatalog', () => ({ getTraitCatalog: vi.fn() }))

const catalog = {
  traits: [
    { label: 'Empathique', aliases: [], axis: 'Empathique_Insensible', sphere: 'Caractère', pole: 'positive' as const },
    { label: 'Loyale', aliases: ['Loyal'], axis: 'Loyale_Traîtresse', sphere: 'Caractère', pole: 'positive' as const },
    { label: 'Provocatrice', aliases: ['Provocateur'], axis: 'Diplomate_Provocatrice', sphere: 'Caractère', pole: 'negative' as const },
  ],
}

const writes: Array<TraitRequirementValue[] | undefined> = []
const pendings: boolean[] = []

function Host({ initial }: { initial?: TraitRequirementValue[] }) {
  const [value, setValue] = useState<TraitRequirementValue[] | undefined>(initial)
  return (
    <>
      <TraitRequirementsEditor
        idPrefix="t"
        value={value}
        onChange={(next) => {
          writes.push(next)
          setValue(next)
        }}
        onPendingChange={(pending) => pendings.push(pending)}
      />
      <output data-testid="stored">{JSON.stringify(value ?? null)}</output>
    </>
  )
}

const stored = () => JSON.parse(screen.getByTestId('stored').textContent ?? 'null') as TraitRequirementValue[] | null
const traitInput = () => screen.getByLabelText('Trait') as HTMLInputElement

async function renderReady(initial: TraitRequirementValue[] = [{ trait: '', minValue: 5 }]) {
  render(<Host initial={initial} />)
  await act(async () => {
    await traitCatalogResource.ensureLoaded()
  })
}

describe('TraitRequirementsEditor — catalogue des traits (story 20.19)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    writes.length = 0
    pendings.length = 0
    traitCatalogResource.reset()
    vi.mocked(traitCatalogAPI.getTraitCatalog).mockResolvedValue(catalog)
  })

  it('autocomplétion : les libellés et les alias du catalogue des traits', async () => {
    await renderReady()
    const list = document.getElementById(traitInput().getAttribute('list') ?? '')!
    const values = [...list.querySelectorAll('option')].map((option) => option.getAttribute('value'))
    expect(values).toEqual(['Empathique', 'Loyale', 'Provocatrice', 'Loyal', 'Provocateur'])
  })

  it('R21-a : « empathique » écrit `Empathique`, le champ le montre à la sortie', async () => {
    await renderReady()
    fireEvent.change(traitInput(), { target: { value: 'empathique' } })
    expect(stored()).toEqual([{ trait: 'Empathique', minValue: 5 }])
    expect(traitInput()).toHaveValue('empathique')
    fireEvent.blur(traitInput())
    expect(traitInput()).toHaveValue('Empathique')
  })

  it('R21-b : alias de genre « Loyal » et « Provocateur » écrits sous le libellé du catalogue', async () => {
    await renderReady([{ trait: '', minValue: 1 }, { trait: '', minValue: 2 }])
    const [first, second] = screen.getAllByLabelText('Trait')
    fireEvent.change(first, { target: { value: 'Loyal' } })
    fireEvent.change(second, { target: { value: 'Provocateur' } })
    expect(stored()).toEqual([
      { trait: 'Loyale', minValue: 1 },
      { trait: 'Provocatrice', minValue: 2 },
    ])
  })

  it('R21-c : « Empatique » refusé, raison et suggestion ; rien n’est écrit ; la suggestion s’écrit au clic', async () => {
    await renderReady([{ trait: 'Loyale', minValue: 5 }])
    fireEvent.change(traitInput(), { target: { value: 'Empatique' } })
    expect(stored()).toEqual([{ trait: 'Loyale', minValue: 5 }])
    expect(writes).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent("« Empatique » n'est pas au catalogue des traits : saisie refusée.")
    expect(traitInput()).toHaveAttribute('aria-invalid', 'true')
    expect(pendings).toEqual([true])
    const notice = screen.getByTestId('catalog-refusal')
    expect(notice).toHaveTextContent('Au catalogue : Empathique')
    fireEvent.click(within(notice).getByRole('button', { name: 'Empathique' }))
    expect(stored()).toEqual([{ trait: 'Empathique', minValue: 5 }])
    expect(traitInput()).toHaveValue('Empathique')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(pendings).toEqual([true, false])
  })

  it('« annuler » rend au champ la valeur du store', async () => {
    await renderReady([{ trait: 'Loyale', minValue: 5 }])
    fireEvent.change(traitInput(), { target: { value: 'Empatique' } })
    fireEvent.click(screen.getByRole('button', { name: 'annuler' }))
    expect(traitInput()).toHaveValue('Loyale')
    expect(screen.queryByTestId('catalog-refusal')).toBeNull()
    expect(writes).toEqual([])
  })

  it('début d’un trait du catalogue : pas de refus pendant la frappe, refus à la sortie du champ', async () => {
    await renderReady()
    fireEvent.change(traitInput(), { target: { value: 'Empa' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(stored()).toEqual([{ trait: '', minValue: 5 }])
    fireEvent.blur(traitInput())
    expect(screen.getByRole('alert')).toHaveTextContent("« Empa » n'est pas au catalogue des traits")
  })

  it('R21-f : valeur hors catalogue déjà au document affichée, signalée, jamais réécrite', async () => {
    await renderReady([{ trait: 'Empatique', minValue: 5 }])
    expect(traitInput()).toHaveValue('Empatique')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('catalog-refusal')).toHaveTextContent("« Empatique » n'est pas au catalogue des traits ; gardé tel quel.")
    fireEvent.focus(traitInput())
    fireEvent.blur(traitInput())
    fireEvent.change(screen.getByLabelText('Minimum'), { target: { value: '6' } })
    expect(stored()).toEqual([{ trait: 'Empatique', minValue: 6 }])
  })

  it('catalogue injoignable : saisie libre, avertissement', async () => {
    vi.mocked(traitCatalogAPI.getTraitCatalog).mockRejectedValue(networkFailure())
    await renderReady()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Catalogue indisponible, saisie libre active : serveur injoignable/i)
    fireEvent.change(traitInput(), { target: { value: 'Empatique' } })
    expect(stored()).toEqual([{ trait: 'Empatique', minValue: 5 }])
  })

  it('catalogue encore en chargement : la saisie attend, puis s’écrit si elle est connue', async () => {
    let resolve!: (value: typeof catalog) => void
    vi.mocked(traitCatalogAPI.getTraitCatalog).mockReturnValue(new Promise((r) => (resolve = r)))
    render(<Host initial={[{ trait: '', minValue: 5 }]} />)
    fireEvent.change(traitInput(), { target: { value: 'Loyal' } })
    expect(stored()).toEqual([{ trait: '', minValue: 5 }])
    await act(async () => resolve(catalog))
    await waitFor(() => expect(stored()).toEqual([{ trait: 'Loyale', minValue: 5 }]))
  })

  it('« annuler » à la place de « Retirer » tant que la saisie est refusée (board `Graphe`, prop `inconnu`)', async () => {
    await renderReady([{ trait: 'Loyale', minValue: 5 }])
    expect(screen.getByRole('button', { name: 'Retirer' })).toBeInTheDocument()
    fireEvent.change(traitInput(), { target: { value: 'Empatique' } })
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull()
    const row = screen.getByTestId('t-row-0')
    const cancel = within(row).getByRole('button', { name: 'annuler' })
    expect(within(screen.getByTestId('catalog-refusal')).queryByRole('button', { name: 'annuler' })).toBeNull()
    fireEvent.click(cancel)
    expect(screen.getByRole('button', { name: 'Retirer' })).toBeInTheDocument()
  })

  it('retirer une rangée ne passe pas son brouillon à la voisine ; celui de la voisine la suit', async () => {
    await renderReady([
      { trait: 'Loyale', minValue: 1 },
      { trait: 'Empathique', minValue: 2 },
      { trait: 'Provocatrice', minValue: 3 },
    ])
    const values = () => screen.getAllByLabelText('Trait').map((input) => (input as HTMLInputElement).value)
    const [first, , third] = screen.getAllByLabelText('Trait')
    // Début d'un trait : brouillon en cours, « Retirer » reste là.
    fireEvent.change(first, { target: { value: 'Empa' } })
    fireEvent.change(third, { target: { value: 'Provo' } })
    fireEvent.click(within(screen.getByTestId('t-row-0')).getByRole('button', { name: 'Retirer' }))
    expect(stored()).toEqual([
      { trait: 'Empathique', minValue: 2 },
      { trait: 'Provocatrice', minValue: 3 },
    ])
    expect(values()).toEqual(['Empathique', 'Provo'])
  })
})
