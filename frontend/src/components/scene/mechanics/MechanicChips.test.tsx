/**
 * Story 20.9 lot A : rangée de puces d'une réponse et popover « Mécaniques de la réponse ».
 * Une puce ou « + » ouvre le même popover, un seul dans l'app ; ÉCHAP le ferme et rend le focus à
 * la puce ; un clic dehors le ferme ; chaque saisie s'écrit dans le store.
 */
import { MemoryRouter } from 'react-router-dom'
import { HELP_TERMS } from '../../../utils/helpTerms'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { graphUndoRedoShortcuts } from '../../../hooks/useGraphToolbar'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { documentToGraph } from '../../../utils/documentToGraph'
import { normalizeTestBars } from '../../../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../../../utils/syncDocLayout'
import { mechanicChipItems, type TextCardChoice } from '../../../utils/textCardLayout'
import { toastManager } from '../../../store/toastStore'
import { MechanicChips } from './MechanicChips'
import { rowOfAnchor } from './mechanicChipsModel'
import { skillCheckCatalogResource } from '../../../hooks/useSkillCheckCatalog'
import { traitCatalogResource } from '../../../hooks/useTraitCatalog'
import { flagCatalogResource } from '../../../hooks/useFlagCatalog'
import * as flagsAPI from '../../../api/flags'
import * as skillCheckCatalogAPI from '../../../api/skillCheckCatalog'
import * as traitCatalogAPI from '../../../api/traitCatalog'

vi.mock('../../../api/graph', () => ({}))
vi.mock('../../../api/flags', () => ({ listFlags: vi.fn().mockResolvedValue({ flags: [], total: 0 }) }))
vi.mock('../../../api/context', () => ({ listCommunities: vi.fn().mockResolvedValue({ communities: [], total: 0 }) }))
vi.mock('../../../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({
    attributes: [{ id: 'Raison', label: 'Raison' }],
    skills: [
      { id: 'Artisanat', label: 'Artisanat' },
      { id: 'Rhétorique', label: 'Rhétorique' },
    ],
  }),
}))
vi.mock('../../../api/traitCatalog', () => ({
  getTraitCatalog: vi.fn().mockResolvedValue({
    traits: [
      { label: 'Empathique', aliases: [], axis: 'Empathique_Insensible', sphere: 'Caractère', pole: 'positive' },
      { label: 'Loyale', aliases: ['Loyal'], axis: 'Loyale_Traîtresse', sphere: 'Caractère', pole: 'positive' },
    ],
  }),
}))

function load() {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        title: 'Le seuil',
        speaker: 'Grish',
        line: 'Bonjour.',
        choices: [
          { choiceId: 'c0', text: 'Réparez.', test: 'Raison+Artisanat:12', testSuccessNode: 'node-a', respectDelta: -1 },
          { choiceId: 'c1', text: 'Partir.', targetNode: 'node-a' },
          { choiceId: 'c2', text: '', respectDelta: 1 },
          { choiceId: 'c3', text: 'Tenter.', traitRequirements: [{ trait: '', minValue: 1 }] },
          { choiceId: 'c4', text: 'Comprendre.', traitRequirements: [{ trait: 'Empatique', minValue: 5 }] },
          { choiceId: 'c5', text: 'Insister.', condition: 'FLAG_VU == true' },
        ],
      },
      { id: 'node-a', speaker: 'Grish', line: 'Bien.' },
    ],
  }
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({ nodes, edges, document, layout, undoStack: [], redoStack: [], hasUnsavedChanges: false })
}

const docChoice = (key: string) =>
  (
    (useGraphStore.getState().document as { nodes: Array<{ id: string; choices?: Array<Record<string, unknown>> }> })
      .nodes.find((n) => n.id === 'START')!.choices ?? []
  ).find((c) => c.choiceId === key)!

function Row({ choiceKey, num, readOnly = false, active = true }: { choiceKey: string; num: string; readOnly?: boolean; active?: boolean }) {
  const choice = useGraphStore(
    (s) =>
      ((s.nodes.find((n) => n.id === 'START')?.data.choices ?? []) as TextCardChoice[]).find(
        (c) => (c as { choiceId?: string }).choiceId === choiceKey
      )!
  )
  return (
    <div data-testid={`row-${choiceKey}`}>
      <MechanicChips
        nodeId="START"
        choiceKey={choiceKey}
        num={num}
        items={mechanicChipItems(choice)}
        readOnly={readOnly}
        canAdd={Boolean(choice.text)}
        active={active}
        chipStyle={{}}
        addStyle={{}}
      />
    </div>
  )
}

function Shortcuts({ children }: { children: ReactNode }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(false))
  return <>{children}</>
}

const popover = () => screen.queryByRole('dialog', { name: 'Mécaniques de la réponse' })
const footer = () => screen.getByTestId('choice-mechanics-footer')
const rect = (top: number, left: number, height = 24) =>
  ({ top, bottom: top + height, left, right: left + 80, width: 80, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
/** Laisse passer quelques images : le popover suit son ancre par `requestAnimationFrame`. */
const frames = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)))
const row = (key: string) => within(screen.getByTestId(`row-${key}`))

// Catalogues chargés d'avance (cache de module) : chaque test écrit dès sa première frappe.
beforeAll(async () => {
  await Promise.all([skillCheckCatalogResource.ensureLoaded(), traitCatalogResource.ensureLoaded(), flagCatalogResource.ensureLoaded()])
})

describe('MechanicChips — puces et popover de la réponse (story 20.9 lot A)', () => {
  beforeEach(() => {
    load()
    useGraphViewStore.setState({ mechanicsPopover: null })
  })
  afterEach(() => useGraphViewStore.setState({ mechanicsPopover: null }))

  it('chaque puce est un bouton, puis « + » ; la puce de test ouvre le popover, test en tête', () => {
    render(<Row choiceKey="c0" num="01" />)
    const chips = row('c0').getAllByTestId('mechanic-chip')
    expect(chips.map((c) => c.tagName)).toEqual(['BUTTON', 'BUTTON'])
    expect(row('c0').getByRole('button', { name: 'Ajouter une mécanique' })).toBeInTheDocument()
    fireEvent.click(chips[0])
    const dialog = popover()!
    expect(dialog).toBeInTheDocument()
    // Sans champ désigné, le focus initial va au popover, une fois placé.
    expect(dialog).toHaveFocus()
    expect(dialog).toHaveTextContent('Mécaniques — réponse 01, Le seuil')
    expect(within(dialog).getByTestId('choice-mechanics-test')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Difficulté')).toHaveValue('12')
    expect(dialog).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE · ENREGISTRÉ AU FIL DE LA SAISIE')
    expect(chips[0]).toHaveAttribute('aria-expanded', 'true')
  })

  it('« + » puis Respect +1 : `respectDelta: 1` écrit au fil de la saisie, la puce apparaît', () => {
    render(<Row choiceKey="c1" num="02" />)
    expect(row('c1').queryAllByTestId('mechanic-chip')).toHaveLength(0)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    const dialog = popover()!
    expect(dialog).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    expect(dialog).not.toHaveTextContent('4 ISSUES')
    expect(within(dialog).getByRole('button', { name: 'Ajouter : Test' })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter : Respect' }))
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '1' } })
    expect(docChoice('c1').respectDelta).toBe(1)
    expect(row('c1').getByTestId('mechanic-chip')).toHaveTextContent('Respect +1')
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '' } })
    expect('respectDelta' in docChoice('c1')).toBe(false)
    expect(row('c1').queryAllByTestId('mechanic-chip')).toHaveLength(0)
  })

  it('ÉCHAP, même dans un champ du popover : fermé, focus sur la puce qui l’a ouvert', () => {
    render(<Row choiceKey="c0" num="01" />)
    const chip = row('c0').getAllByTestId('mechanic-chip')[1]
    fireEvent.click(chip)
    const field = within(popover()!).getByRole('spinbutton', { name: 'Respect' })
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(popover()).toBeNull()
    expect(chip).toHaveFocus()
  })

  it('« ? » : définition sous le champ, saisie hors catalogue gardée ; ÉCHAP ferme l’aide, puis le popover', () => {
    render(
      <MemoryRouter>
        <Row choiceKey="c1" num="02" />
      </MemoryRouter>
    )
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    const dialog = popover()!
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter : Trait requis' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter un trait requis' }))
    fireEvent.change(within(dialog).getByLabelText('Trait'), { target: { value: 'INCONNU_DU_CATALOGUE' } })
    const help = within(dialog).getByRole('button', { name: `Aide : ${HELP_TERMS.trait.name}` })
    help.focus()
    fireEvent.click(help)
    expect(within(dialog).getByRole('note')).toHaveTextContent(HELP_TERMS.trait.definition)
    expect(within(dialog).getByLabelText('Trait')).toHaveValue('INCONNU_DU_CATALOGUE')
    fireEvent.keyDown(help, { key: 'Escape' })
    expect(within(dialog).queryByRole('note')).toBeNull()
    expect(popover()).toBe(dialog)
    expect(help).toHaveFocus()
    expect(within(dialog).getByLabelText('Trait')).toHaveValue('INCONNU_DU_CATALOGUE')
    fireEvent.keyDown(help, { key: 'Escape' })
    expect(popover()).toBeNull()
  })

  it('bouton « ÉCHAP » : fermé, focus rendu ; clic dehors : fermé, focus laissé', () => {
    render(
      <>
        <Row choiceKey="c0" num="01" />
        <button type="button">ailleurs</button>
      </>
    )
    const add = row('c0').getByRole('button', { name: 'Ajouter une mécanique' })
    fireEvent.click(add)
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Fermer les mécaniques (ÉCHAP)' }))
    expect(popover()).toBeNull()
    expect(add).toHaveFocus()
    fireEvent.click(add)
    expect(popover()).not.toBeNull()
    const outside = screen.getByRole('button', { name: 'ailleurs' })
    fireEvent.pointerDown(outside)
    expect(popover()).toBeNull()
  })

  it('un seul popover dans l’app : ouvrir celui d’une autre réponse ferme le premier ; la même puce le referme', () => {
    render(
      <>
        <Row choiceKey="c0" num="01" />
        <Row choiceKey="c1" num="02" />
      </>
    )
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    expect(screen.getAllByRole('dialog', { name: 'Mécaniques de la réponse' })).toHaveLength(1)
    expect(popover()).toHaveTextContent('réponse 02')
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    expect(popover()).toBeNull()
  })

  it('« retirer le test » : test et issues partis, ligne « Test · aucun · + ajouter »', () => {
    render(<Row choiceKey="c0" num="01" />)
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    fireEvent.click(within(popover()!).getByRole('button', { name: 'retirer le test' }))
    expect('test' in docChoice('c0')).toBe(false)
    expect('testSuccessNode' in docChoice('c0')).toBe(false)
    expect(within(popover()!).getByRole('button', { name: 'Ajouter : Test' })).toBeInTheDocument()
    act(() => useGraphStore.getState().undo())
    expect(docChoice('c0')).toMatchObject({ test: 'Raison+Artisanat:12', testSuccessNode: 'node-a' })
  })

  it('test posé depuis « + » sur une réponse suivie : sa carte devient l’issue « Réussite »', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Test' }))
    fireEvent.change(within(popover()!).getByLabelText('Caractéristique'), { target: { value: 'Raison' } })
    // Incomplet : rien n'est écrit, la suite reste en place.
    expect('test' in docChoice('c1')).toBe(false)
    expect(docChoice('c1')).toMatchObject({ targetNode: 'node-a' })
    fireEvent.change(within(popover()!).getByLabelText('Compétence'), { target: { value: 'Artisanat' } })
    fireEvent.change(within(popover()!).getByLabelText('Difficulté'), { target: { value: '12' } })
    expect(docChoice('c1')).toMatchObject({ test: 'Raison+Artisanat:12', testSuccessNode: 'node-a' })
    expect('targetNode' in docChoice('c1')).toBe(false)
    expect(popover()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE')
  })

  it('rangée inactive (canvas masqué) ou démontée : le popover qu’elle avait ouvert se ferme', () => {
    const { rerender, unmount } = render(<Row choiceKey="c0" num="01" />)
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    rerender(<Row choiceKey="c0" num="01" active={false} />)
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    rerender(<Row choiceKey="c0" num="01" />)
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    expect(popover()).not.toBeNull()
    unmount()
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
  })

  it('ancien champ libre `condition` : puce lisible dans toutes les vues, « retirer » dans le popover, annulable', async () => {
    toastManager.clear()
    render(<Row choiceKey="c5" num="06" />)
    const chip = row('c5').getByRole('button', { name: 'Condition (ancien format)' })
    expect(chip).toHaveAttribute('title', 'Condition (ancien format) : FLAG_VU == true')
    fireEvent.click(chip)
    const dialog = popover()!
    expect(dialog).toHaveTextContent('FLAG_VU == true')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirer la condition (ancien format)' }))
    expect(docChoice('c5')).not.toHaveProperty('condition')
    expect(docChoice('c5').text).toBe('Insister.')
    expect(row('c5').queryByRole('button', { name: 'Condition (ancien format)' })).toBeNull()
    expect(popover()).not.toHaveTextContent('ancien format')
    expect(popover()).toHaveFocus()

    const toast = toastManager.getToasts().at(-1)!
    expect(toast.message).toBe('Condition (ancien format) retirée')
    act(() => toast.actions![0].action())
    expect(docChoice('c5').condition).toBe('FLAG_VU == true')
  })

  it('réponse sans ancien champ `condition` : ni puce ni rangée', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByTestId('mechanic-add'))
    expect(popover()).not.toHaveTextContent('ancien format')
  })

  it('lecture seule : l’ancienne condition se lit, sans popover', () => {
    render(<Row choiceKey="c5" num="06" readOnly />)
    expect(row('c5').getByTestId('mechanic-chip')).toHaveTextContent('Condition (ancien format)')
    expect(row('c5').queryByRole('button')).toBeNull()
  })

  it('lecture seule : les puces se lisent, ni « + » ni popover', () => {
    render(<Row choiceKey="c0" num="01" readOnly />)
    expect(row('c0').getAllByTestId('mechanic-chip').map((c) => c.tagName)).toEqual(['SPAN', 'SPAN'])
    expect(row('c0').queryByRole('button')).toBeNull()
  })

  it('la puce d’origine décide de la rangée dépliée', () => {
    expect(rowOfAnchor('trait-0')).toBe('trait')
    expect(rowOfAnchor('respect')).toBe('respect')
    expect(rowOfAnchor('test')).toBeNull()
    expect(rowOfAnchor('add')).toBeNull()
    expect(rowOfAnchor('condition')).toBe('condition')
    expect(rowOfAnchor('effects')).toBe('effects')
  })

  it('vue technique (lot B) : « Cond. » et « Effets » en fin de rangée, résumé entier en title ; vue texte : non', () => {
    const choice = {
      text: 'Forcer',
      respectDelta: 1,
      visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'A', equals: true }] },
      choiceEffects: [{ kind: 'set_bool', flagId: 'B', value: false }],
    }
    expect(mechanicChipItems(choice).map((i) => i.anchor)).toEqual(['respect'])
    const items = mechanicChipItems(choice, { technical: true })
    expect(items.map((i) => i.anchor)).toEqual(['respect', 'condition', 'effects'])
    expect(items[1].label).toMatch(/^Cond\. .*A/)
    expect(items[1].title).toMatch(/^Condition : .*A/)
    expect(items[2]).toEqual({ anchor: 'effects', label: 'Effets B = false', title: 'Effets : B = false' })
    expect(mechanicChipItems({ text: 'x', visibilityConditions: { items: [] } }, { technical: true })).toEqual([])
  })

  it('story 11.3 : flag du catalogue en minuscules posé par un effet, écrit au document sous sa forme du catalogue', async () => {
    vi.mocked(flagsAPI.listFlags).mockResolvedValueOnce({
      total: 1,
      flags: [{ id: 'Flag_porte_ouverte', label: 'Porte ouverte', type: 'bool', semanticType: 'bool', category: 'Item', defaultValue: 'false', tags: [], isFavorite: false }],
    })
    flagCatalogResource.reset()
    await act(async () => {
      await flagCatalogResource.ensureLoaded()
    })
    try {
      render(<Row choiceKey="c1" num="02" />)
      fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
      fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Effets' }))
      fireEvent.change(within(popover()!).getByLabelText('Ajouter un effet'), { target: { value: 'set_bool' } })
      fireEvent.change(await within(popover()!).findByLabelText("Flag de l'effet"), { target: { value: 'flag_porte_ouverte' } })
      await waitFor(() =>
        expect(docChoice('c1').choiceEffects).toEqual([{ kind: 'set_bool', flagId: 'Flag_porte_ouverte', value: true }]),
      )
      expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    } finally {
      flagCatalogResource.reset()
      await act(async () => {
        await flagCatalogResource.ensureLoaded()
      })
    }
  })

  it('test incomplet : rien n’est écrit, le pied le dit ; « annuler » replie l’éditeur ouvert par « + ajouter »', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Test' }))
    expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    fireEvent.change(within(popover()!).getByLabelText('Caractéristique'), { target: { value: 'Raison' } })
    expect(footer()).toHaveTextContent('TEST INCOMPLET — NON ENREGISTRÉ')
    expect('test' in docChoice('c1')).toBe(false)
    fireEvent.click(within(popover()!).getByRole('button', { name: 'annuler' }))
    expect(within(popover()!).queryByTestId('choice-mechanics-test')).toBeNull()
    expect(within(popover()!).getByRole('button', { name: 'Ajouter : Test' })).toBeInTheDocument()
    expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
  })

  it('test existant vidé d’un champ : le store garde le test, le pied dit « TEST INCOMPLET »', () => {
    render(<Row choiceKey="c0" num="01" />)
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    fireEvent.change(within(popover()!).getByLabelText('Difficulté'), { target: { value: '' } })
    expect(footer()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE · TEST INCOMPLET — NON ENREGISTRÉ')
    expect(docChoice('c0').test).toBe('Raison+Artisanat:12')
    fireEvent.change(within(popover()!).getByLabelText('Difficulté'), { target: { value: '14' } })
    expect(docChoice('c0').test).toBe('Raison+Artisanat:14')
    expect(footer()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE · ENREGISTRÉ AU FIL DE LA SAISIE')
  })

  it('libellé de la puce de test : compétence et DD (board `Carte`)', () => {
    render(<Row choiceKey="c0" num="01" />)
    expect(row('c0').getAllByTestId('mechanic-chip')[0]).toHaveTextContent('Test Artisanat · DD 12')
  })

  it('puce d’origine disparue pendant l’édition : le popover reste à sa place, ÉCHAP rend le focus au « + »', async () => {
    render(<Row choiceKey="c0" num="01" />)
    const respect = row('c0').getAllByTestId('mechanic-chip')[1]
    respect.getBoundingClientRect = () => rect(100, 200)
    fireEvent.click(respect)
    await frames()
    const dialog = popover()!
    const placed = { top: dialog.style.top, left: dialog.style.left }
    expect(placed).toEqual({ top: '133px', left: '160px' })
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '' } })
    expect(row('c0').getAllByTestId('mechanic-chip')).toHaveLength(1)
    await frames()
    expect({ top: popover()!.style.top, left: popover()!.style.left }).toEqual(placed)
    fireEvent.keyDown(within(popover()!).getByRole('spinbutton', { name: 'Respect' }), { key: 'Escape' })
    expect(popover()).toBeNull()
    expect(row('c0').getByRole('button', { name: 'Ajouter une mécanique' })).toHaveFocus()
  })

  it('réponse au texte vide dont la seule puce disparaît : la rangée reste, le popover aussi', () => {
    render(<Row choiceKey="c2" num="03" />)
    expect(row('c2').queryByRole('button', { name: 'Ajouter une mécanique' })).toBeNull()
    fireEvent.click(row('c2').getByTestId('mechanic-chip'))
    fireEvent.change(within(popover()!).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '' } })
    expect('respectDelta' in docChoice('c2')).toBe(false)
    expect(popover()).not.toBeNull()
    expect(useGraphViewStore.getState().mechanicsPopover).not.toBeNull()
    fireEvent.keyDown(within(popover()!).getByRole('spinbutton', { name: 'Respect' }), { key: 'Escape' })
    expect(popover()).toBeNull()
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
  })

  it('une autre puce de la même rangée : le popover repart sur la rangée de cette puce', () => {
    render(<Row choiceKey="c0" num="01" />)
    const [test, respect] = row('c0').getAllByTestId('mechanic-chip')
    fireEvent.click(test)
    expect(within(popover()!).queryByRole('spinbutton', { name: 'Respect' })).toBeNull()
    fireEvent.click(respect)
    expect(screen.getAllByRole('dialog', { name: 'Mécaniques de la réponse' })).toHaveLength(1)
    expect(within(popover()!).getByRole('spinbutton', { name: 'Respect' })).toHaveValue(-1)
    expect(respect).toHaveAttribute('aria-expanded', 'true')
  })

  it('trait sans nom : pas de puce, la rangée dit « aucun » et « + ajouter »', () => {
    render(<Row choiceKey="c3" num="04" />)
    expect(row('c3').queryAllByTestId('mechanic-chip')).toHaveLength(0)
    fireEvent.click(row('c3').getByRole('button', { name: 'Ajouter une mécanique' }))
    expect(within(popover()!).getByRole('button', { name: 'Ajouter : Trait requis' })).toBeInTheDocument()
  })

  it('ÉCHAP avec la liste de suggestions ouverte : seule la liste se ferme', async () => {
    render(<Row choiceKey="c0" num="01" />)
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    const attribute = within(popover()!).getByLabelText('Caractéristique')
    act(() => attribute.focus())
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument())
    fireEvent.keyDown(attribute, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(popover()).not.toBeNull()
    fireEvent.keyDown(attribute, { key: 'Escape' })
    expect(popover()).toBeNull()
  })

  it('TAB et MAJ+TAB bouclent dans le popover', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    const dialog = popover()!
    const first = within(dialog).getByRole('button', { name: 'Fermer les mécaniques (ÉCHAP)' })
    const last = within(dialog).getByRole('button', { name: 'Ajouter : Effets' })
    last.focus()
    expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false)
    expect(first).toHaveFocus()
    expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(last).toHaveFocus()
    // Au milieu, TAB reste natif.
    const middle = within(dialog).getByRole('button', { name: 'Ajouter : Respect' })
    middle.focus()
    expect(fireEvent.keyDown(middle, { key: 'Tab' })).toBe(true)
  })

  it('Condition, Effets, Trait requis : écrits dans le store ; undo, le résumé suit et rien ne ressuscite', async () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Condition' }))
    fireEvent.click(await within(popover()!).findByRole('button', { name: /\+ Condition/i }))
    expect((docChoice('c1').visibilityConditions as { items: unknown[] }).items).toHaveLength(1)
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Effets' }))
    expect(within(popover()!).getByRole('button', { name: 'Modifier : Condition' })).toBeInTheDocument()
    fireEvent.change(await within(popover()!).findByLabelText('Ajouter un effet'), { target: { value: 'set_bool' } })
    expect(docChoice('c1').choiceEffects).toHaveLength(1)

    act(() => useGraphStore.getState().undo())
    expect('choiceEffects' in docChoice('c1')).toBe(false)
    expect(docChoice('c1').visibilityConditions).toBeDefined()
    expect(within(popover()!).getByRole('button', { name: 'Replier : Effets' })).toBeInTheDocument()
    act(() => useGraphStore.getState().undo())
    expect('visibilityConditions' in docChoice('c1')).toBe(false)
    expect(within(popover()!).getByRole('button', { name: 'Ajouter : Condition' })).toBeInTheDocument()
    expect(popover()).toHaveTextContent('toujours visible')

    fireEvent.change(within(popover()!).getByLabelText('Ajouter un effet'), { target: { value: 'set_bool' } })
    expect(docChoice('c1').choiceEffects).toHaveLength(1)
    expect('visibilityConditions' in docChoice('c1')).toBe(false)

    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Trait requis' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter un trait requis' }))
    expect(docChoice('c1').traitRequirements).toEqual([{ trait: '', minValue: 0 }])
    expect(row('c1').queryAllByTestId('mechanic-chip')).toHaveLength(0)
    // Un trait du catalogue (story 20.19) : un trait inconnu ne s'écrirait pas.
    fireEvent.change(within(popover()!).getByLabelText('Trait'), { target: { value: 'Loyale' } })
    expect(docChoice('c1').traitRequirements).toEqual([{ trait: 'Loyale', minValue: 0 }])
    expect(row('c1').getByTestId('mechanic-chip')).toHaveTextContent('Loyale ≥ 0')
  })

  it('CTRL+Z dans Respect : l’undo du store ; dans l’éditeur de test : celui du champ', () => {
    render(
      <Shortcuts>
        <Row choiceKey="c0" num="01" />
      </Shortcuts>
    )
    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[1])
    const field = within(popover()!).getByRole('spinbutton', { name: 'Respect' })
    fireEvent.change(field, { target: { value: '3' } })
    expect(docChoice('c0').respectDelta).toBe(3)
    expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(false)
    expect(docChoice('c0').respectDelta).toBe(-1)
    expect(within(popover()!).getByRole('spinbutton', { name: 'Respect' })).toHaveValue(-1)

    fireEvent.click(row('c0').getAllByTestId('mechanic-chip')[0])
    const dc = within(popover()!).getByLabelText('Difficulté')
    expect(dc.closest('[data-store-undo]')).toBeNull()
    const undoDepth = useGraphStore.getState().undoStack.length
    expect(fireEvent.keyDown(dc, { key: 'z', ctrlKey: true })).toBe(true)
    expect(useGraphStore.getState().undoStack).toHaveLength(undoDepth)
  })

})

describe('graphViewStore — popover de mécaniques', () => {
  afterEach(() => useGraphViewStore.setState({ mechanicsPopover: null }))

  it('ouvrir remplace, fermer avec un propriétaire ne ferme que le sien', () => {
    const store = useGraphViewStore.getState()
    store.openMechanics({ nodeId: 'A', choiceKey: 'c0', owner: 'r1', anchor: 'test' })
    store.openMechanics({ nodeId: 'B', choiceKey: 'c1', owner: 'r2', anchor: 'add' })
    expect(useGraphViewStore.getState().mechanicsPopover).toMatchObject({ nodeId: 'B', owner: 'r2' })
    useGraphViewStore.getState().closeMechanics('r1')
    expect(useGraphViewStore.getState().mechanicsPopover).not.toBeNull()
    useGraphViewStore.getState().closeMechanics('r2')
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
    store.openMechanics({ nodeId: 'B', choiceKey: 'c1', owner: 'r2', anchor: 'add' })
    useGraphViewStore.getState().closeMechanics()
    expect(useGraphViewStore.getState().mechanicsPopover).toBeNull()
  })
})

describe('placement du popover', () => {
  const originalHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  const originalInnerHeight = window.innerHeight
  beforeEach(() => {
    load()
    useGraphViewStore.setState({ mechanicsPopover: null })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.getAttribute('role') === 'dialog' ? 300 : 0
      },
    })
  })
  afterEach(() => {
    if (originalHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalHeight)
    window.innerHeight = originalInnerHeight
    useGraphViewStore.setState({ mechanicsPopover: null })
  })

  it('sous la puce s’il y a la place, au-dessus sinon, borné à la fenêtre si ni l’un ni l’autre', () => {
    window.innerHeight = 768
    const { unmount } = render(<Row choiceKey="c0" num="01" />)
    const chip = row('c0').getAllByTestId('mechanic-chip')[0]
    chip.getBoundingClientRect = () => rect(100, 300)
    fireEvent.click(chip)
    expect(popover()!.style.top).toBe('133px')
    fireEvent.click(chip)
    chip.getBoundingClientRect = () => rect(600, 300)
    fireEvent.click(chip)
    // 600 − 9 − 300
    expect(popover()!.style.top).toBe('291px')
    unmount()

    window.innerHeight = 400
    render(<Row choiceKey="c0" num="01" />)
    const low = row('c0').getAllByTestId('mechanic-chip')[0]
    low.getBoundingClientRect = () => rect(200, 300)
    fireEvent.click(low)
    // Ni dessous (233 + 300 > 400) ni dessus (200 − 309 < 12) : 400 − 300 − 12.
    expect(popover()!.style.top).toBe('88px')
  })
})

describe('MechanicChips — mécanique tirée des catalogues (story 20.19)', () => {
  beforeEach(() => {
    load()
    useGraphViewStore.setState({ mechanicsPopover: null })
  })
  afterEach(() => useGraphViewStore.setState({ mechanicsPopover: null }))

  it('R21-f : trait hors catalogue au document — puce gardée et marquée, résumé suffixé, autosave intact', () => {
    render(<Row choiceKey="c4" num="05" />)
    const chip = row('c4').getByTestId('mechanic-chip')
    expect(chip).toHaveTextContent('Empatique ≥ 5')
    expect(chip).toHaveAttribute('data-out-of-catalog', 'true')
    expect(chip).toHaveAttribute('title', 'Empatique ≥ 5 — hors catalogue des traits')
    fireEvent.click(chip)
    const dialog = popover()!
    expect(within(dialog).getByRole('button', { name: /^Replier : Trait requis/ }).closest('div')).toBeTruthy()
    expect(dialog).toHaveTextContent('Empatique ≥ 5 (hors catalogue)')
    expect(within(dialog).getByTestId('catalog-refusal')).toHaveTextContent("« Empatique » n'est pas au catalogue des traits ; gardé tel quel.")
    expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    // Une autre mécanique s'écrit ; le trait inconnu reste tel quel.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter : Respect' }))
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Respect' }), { target: { value: '2' } })
    expect(docChoice('c4')).toMatchObject({ respectDelta: 2, traitRequirements: [{ trait: 'Empatique', minValue: 5 }] })
  })

  it('invité : puces lues sans demander les catalogues, réservés aux comptes', async () => {
    const { user } = useAuthStore.getState()
    const catalogs = [traitCatalogResource, skillCheckCatalogResource, flagCatalogResource]
    const fetchers = [traitCatalogAPI.getTraitCatalog, skillCheckCatalogAPI.getSkillCheckCatalog, flagsAPI.listFlags]
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    act(() => catalogs.forEach((catalog) => catalog.reset()))
    fetchers.forEach((fetcher) => vi.mocked(fetcher).mockClear())
    try {
      render(
        <>
          <Row choiceKey="c4" num="05" readOnly />
          <Row choiceKey="c0" num="01" readOnly />
        </>,
      )
      expect(row('c4').getByText('Empatique ≥ 5')).toBeInTheDocument()
      for (const fetcher of fetchers) expect(fetcher).not.toHaveBeenCalled()
    } finally {
      useAuthStore.setState({ user })
      await act(async () => void (await Promise.all(catalogs.map((catalog) => catalog.ensureLoaded()))))
    }
  })

  it('trait connu : puce sans marque', () => {
    render(<Row choiceKey="c4" num="05" />)
    fireEvent.click(row('c4').getByTestId('mechanic-chip'))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Empathique' }))
    expect(docChoice('c4').traitRequirements).toEqual([{ trait: 'Empathique', minValue: 5 }])
    expect(row('c4').getByTestId('mechanic-chip')).not.toHaveAttribute('data-out-of-catalog')
  })

  it('R21-c : « Empatique » refusé dans le popover, pied « HORS CATALOGUE », suggestion écrite au clic', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Trait requis' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter un trait requis' }))
    fireEvent.change(within(popover()!).getByLabelText('Trait'), { target: { value: 'Empatique' } })
    expect(within(popover()!).getByRole('alert')).toHaveTextContent("« Empatique » n'est pas au catalogue des traits : saisie refusée.")
    expect(footer()).toHaveTextContent('HORS CATALOGUE — NON ENREGISTRÉ')
    expect(docChoice('c1').traitRequirements).toEqual([{ trait: '', minValue: 0 }])
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Empathique' }))
    expect(docChoice('c1').traitRequirements).toEqual([{ trait: 'Empathique', minValue: 0 }])
    expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
  })

  it('R21-b : « Loyal » s’écrit `Loyale`', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Trait requis' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter un trait requis' }))
    fireEvent.change(within(popover()!).getByLabelText('Trait'), { target: { value: 'Loyal' } })
    expect(docChoice('c1').traitRequirements).toEqual([{ trait: 'Loyale', minValue: 0 }])
  })

  it('R21-d : compétence inconnue — test non écrit, raison sous le sous-champ, suggestion écrite au clic', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Test' }))
    const dialog = popover()!
    fireEvent.change(within(dialog).getByLabelText('Caractéristique'), { target: { value: 'Raison' } })
    fireEvent.change(within(dialog).getByLabelText('Compétence'), { target: { value: 'Rhetorik' } })
    fireEvent.change(within(dialog).getByLabelText('Difficulté'), { target: { value: '8' } })
    expect('test' in docChoice('c1')).toBe(false)
    expect(footer()).toHaveTextContent('TEST INCOMPLET — NON ENREGISTRÉ')
    expect(within(dialog).getByRole('alert')).toHaveTextContent("« Rhetorik » n'est pas au catalogue des compétences : saisie refusée.")
    expect(within(dialog).getByLabelText('Compétence')).toHaveAttribute('aria-invalid', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rhétorique' }))
    expect(docChoice('c1').test).toBe('Raison+Rhétorique:8')
    expect(footer()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE · ENREGISTRÉ AU FIL DE LA SAISIE')
  })

  it('caractéristique saisie en minuscules : écrite sous son id du catalogue', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Test' }))
    const dialog = popover()!
    fireEvent.change(within(dialog).getByLabelText('Caractéristique'), { target: { value: 'raison' } })
    fireEvent.change(within(dialog).getByLabelText('Compétence'), { target: { value: 'artisanat' } })
    fireEvent.change(within(dialog).getByLabelText('Difficulté'), { target: { value: '9' } })
    expect(docChoice('c1').test).toBe('Raison+Artisanat:9')
  })

  it('test hors catalogue au document : puce marquée, test gardé tel quel', () => {
    act(() => useGraphStore.getState().updateChoiceMechanics('START', 'c1', 'test', 'Raison+Rhetorik:8'))
    render(<Row choiceKey="c1" num="02" />)
    const chip = row('c1').getAllByTestId('mechanic-chip')[0]
    expect(chip).toHaveTextContent('Test Rhetorik · DD 8')
    expect(chip).toHaveAttribute('title', 'Test Rhetorik · DD 8 — hors catalogue des compétences')
    fireEvent.click(chip)
    expect(within(popover()!).getByTestId('catalog-refusal')).toHaveTextContent("« Rhetorik » n'est pas au catalogue des compétences ; gardé tel quel.")
    expect(docChoice('c1').test).toBe('Raison+Rhetorik:8')
  })

  it('test hors catalogue au document : changer le seul DD s’écrit, la compétence gardée telle quelle', () => {
    act(() => useGraphStore.getState().updateChoiceMechanics('START', 'c1', 'test', 'Raison+Rhetorik:8'))
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getAllByTestId('mechanic-chip')[0])
    fireEvent.change(within(popover()!).getByLabelText('Difficulté'), { target: { value: '9' } })
    expect(docChoice('c1').test).toBe('Raison+Rhetorik:9')
    expect(footer()).toHaveTextContent('4 ISSUES · CHACUNE SA SUITE · ENREGISTRÉ AU FIL DE LA SAISIE')
    // Une nouvelle compétence inconnue, elle, est refusée.
    fireEvent.change(within(popover()!).getByLabelText('Compétence'), { target: { value: 'Rhetorikk' } })
    expect(docChoice('c1').test).toBe('Raison+Rhetorik:9')
    expect(footer()).toHaveTextContent('TEST INCOMPLET — NON ENREGISTRÉ')
  })

  it('début d’un trait du catalogue (« Empa ») : pied « SAISIE EN COURS », pas « HORS CATALOGUE »', () => {
    render(<Row choiceKey="c1" num="02" />)
    fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Trait requis' }))
    fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter un trait requis' }))
    const trait = within(popover()!).getByLabelText('Trait')
    fireEvent.change(trait, { target: { value: 'Empa' } })
    expect(within(popover()!).queryByRole('alert')).toBeNull()
    expect(footer()).toHaveTextContent('SAISIE EN COURS — NON ENREGISTRÉ')
    expect(footer()).not.toHaveTextContent('HORS CATALOGUE')
    fireEvent.blur(trait)
    expect(footer()).toHaveTextContent('HORS CATALOGUE — NON ENREGISTRÉ')
  })

  it('test tapé pendant le chargement du catalogue : écrit à son arrivée', async () => {
    let resolve!: (value: { attributes: Array<{ id: string; label: string }>; skills: Array<{ id: string; label: string }> }) => void
    vi.mocked(skillCheckCatalogAPI.getSkillCheckCatalog).mockReturnValueOnce(new Promise((r) => (resolve = r)))
    skillCheckCatalogResource.reset()
    try {
      render(<Row choiceKey="c1" num="02" />)
      fireEvent.click(row('c1').getByRole('button', { name: 'Ajouter une mécanique' }))
      fireEvent.click(within(popover()!).getByRole('button', { name: 'Ajouter : Test' }))
      const dialog = popover()!
      fireEvent.change(within(dialog).getByLabelText('Caractéristique'), { target: { value: 'Raison' } })
      fireEvent.change(within(dialog).getByLabelText('Compétence'), { target: { value: 'Artisanat' } })
      fireEvent.change(within(dialog).getByLabelText('Difficulté'), { target: { value: '7' } })
      expect('test' in docChoice('c1')).toBe(false)
      expect(footer()).toHaveTextContent('CATALOGUE EN CHARGEMENT — NON ENREGISTRÉ')
      await act(async () => {
        resolve({ attributes: [{ id: 'Raison', label: 'Raison' }], skills: [{ id: 'Artisanat', label: 'Artisanat' }] })
      })
      await waitFor(() => expect(docChoice('c1').test).toBe('Raison+Artisanat:7'))
      expect(footer()).toHaveTextContent('ENREGISTRÉ AU FIL DE LA SAISIE')
    } finally {
      skillCheckCatalogResource.reset()
      await act(async () => {
        await skillCheckCatalogResource.ensureLoaded()
      })
    }
  })
})
