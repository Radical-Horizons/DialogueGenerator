/**
 * Tests du composant ContextRulesEditor (Story 3.4 — Task 4).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CONTEXT_RULES_GUEST_TEXT, ContextRulesEditor } from './ContextRulesEditor'
import { useAuthStore } from '../../store/authStore'
import { useContextRulesStore } from '../../store/contextRulesStore'
import type { ContextRule } from '../../types/api'

vi.mock('../../store/contextRulesStore')

const mockStore = vi.mocked(useContextRulesStore)

function setRole(role: 'writer' | 'guest') {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: '1', username: role === 'guest' ? 'invité' : 'marc', role, is_active: true } as never,
  })
}

const makeRule = (overrides: Partial<ContextRule> = {}): ContextRule => ({
  id: 'rule-1',
  name: 'Lieu → Région',
  enabled: true,
  priority: 1,
  conditionOperator: 'OR',
  conditions: [{ entityType: 'location' }],
  suggestedTypes: ['location'],
  createdAt: '2026-03-22T00:00:00Z',
  updatedAt: '2026-03-22T00:00:00Z',
  ...overrides,
})

const makeStoreMock = (rules: ContextRule[]) => ({
  rules,
  selectedDialogueType: 'salutation',
  source: 'specific' as const,
  isLoading: false,
  error: null,
  loadRules: vi.fn(),
  loadRulesByDialogueType: vi.fn(),
  saveRulesByDialogueType: vi.fn(),
  createRule: vi.fn(),
  updateRule: vi.fn(),
  toggleRule: vi.fn(),
  reorderRules: vi.fn(),
  deleteRule: vi.fn(),
})

describe('ContextRulesEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setRole('writer')
  })

  it('invité : les règles se lisent, aucune action ne s’ouvre', async () => {
    setRole('guest')
    const user = userEvent.setup()
    const store = makeStoreMock([
      makeRule({ id: 'rule-1', name: 'Lieu → Région', priority: 1 }),
      makeRule({ id: 'rule-2', name: 'Personnage → Objet', enabled: false, priority: 2 }),
    ])
    mockStore.mockReturnValue(store as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)

    expect(screen.getByText('Lieu → Région')).toBeInTheDocument()
    expect(screen.getByText('Personnage → Objet')).toBeInTheDocument()
    expect(screen.getByText(CONTEXT_RULES_GUEST_TEXT)).toBeVisible()

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(9) // « + Ajouter règle », puis activer, monter, descendre, supprimer × 2
    for (const button of buttons) {
      expect(button).toBeDisabled()
      await user.click(button)
    }
    expect(screen.queryByTestId('rule-form')).not.toBeInTheDocument()
    for (const write of [store.createRule, store.updateRule, store.toggleRule, store.reorderRules, store.deleteRule]) {
      expect(write).not.toHaveBeenCalled()
    }

    // La lecture reste ouverte : changer de type de dialogue relit ses règles.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type de dialogue' }), 'confrontation')
    expect(store.loadRulesByDialogueType).toHaveBeenCalledWith('confrontation')
  })

  it('invité sans règle : pas d’invitation à en créer une', () => {
    setRole('guest')
    mockStore.mockReturnValue(makeStoreMock([]) as ReturnType<typeof useContextRulesStore>)
    render(<ContextRulesEditor />)
    expect(screen.getByText('Aucune règle définie.')).toBeInTheDocument()
  })

  it('affiche 2 regles avec nom et badge actif/inactif', () => {
    const r1 = makeRule({ id: 'rule-1', name: 'Lieu → Région', enabled: true, priority: 1 })
    const r2 = makeRule({ id: 'rule-2', name: 'Personnage → Objet', enabled: false, priority: 2 })
    mockStore.mockReturnValue(makeStoreMock([r1, r2]) as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)

    expect(screen.getByText('Lieu → Région')).toBeInTheDocument()
    expect(screen.getByText('Personnage → Objet')).toBeInTheDocument()
    // badge actif
    const badges = screen.getAllByTestId('rule-badge')
    expect(badges[0]).toHaveTextContent(/actif/i)
    expect(badges[1]).toHaveTextContent(/inactif/i)
    // priorité affichée
    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.getByText('#2')).toBeInTheDocument()
  })

  it('clic toggle switch → toggleRule(id) appelé', async () => {
    const user = userEvent.setup()
    const toggleRule = vi.fn()
    const rule = makeRule()
    mockStore.mockReturnValue({
      ...makeStoreMock([rule]),
      toggleRule,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /activer\/d.sactiver lieu/i }))

    expect(toggleRule).toHaveBeenCalledWith('rule-1')
  })

  it('clic Supprimer → deleteRule(id) appelé', async () => {
    const user = userEvent.setup()
    const deleteRule = vi.fn()
    const rule = makeRule()
    mockStore.mockReturnValue({
      ...makeStoreMock([rule]),
      deleteRule,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /supprimer lieu/i }))

    expect(deleteRule).toHaveBeenCalledWith('rule-1')
  })

  it('clic bouton haut (index 1) → reorderRules avec les deux regles swappees', async () => {
    const user = userEvent.setup()
    const reorderRules = vi.fn()
    const r1 = makeRule({ id: 'rule-1', priority: 1 })
    const r2 = makeRule({ id: 'rule-2', name: 'Personnage → Objet', priority: 2 })
    mockStore.mockReturnValue({
      ...makeStoreMock([r1, r2]),
      reorderRules,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    const upButtons = screen.getAllByRole('button', { name: /monter/i })
    await user.click(upButtons[1]) // bouton ↑ activé de la règle à index 1

    expect(reorderRules).toHaveBeenCalledWith(['rule-2', 'rule-1'])
  })

  it('clic Ajouter regle → formulaire visible', async () => {
    const user = userEvent.setup()
    mockStore.mockReturnValue(makeStoreMock([]) as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /ajouter r.gle/i }))

    expect(screen.getByRole('textbox', { name: /nom de la r.gle/i })).toBeInTheDocument()
  })

  it('soumission formulaire valide → createRule appelé avec bonnes valeurs', async () => {
    const user = userEvent.setup()
    const createRule = vi.fn()
    mockStore.mockReturnValue({
      ...makeStoreMock([]),
      createRule,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /ajouter r.gle/i }))

    await user.type(screen.getByRole('textbox', { name: /nom de la r.gle/i }), 'Ma règle')
    // Le premier combobox est le type de dialogue, le second est le type de condition.
    await user.selectOptions(screen.getAllByRole('combobox')[1], 'location')
    // Sélection suggestedTypes (checkbox "Personnage")
    await user.click(screen.getByRole('checkbox', { name: /personnage/i }))

    await user.click(screen.getByRole('button', { name: /sauvegarder/i }))

    expect(createRule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ma règle',
        conditions: expect.arrayContaining([expect.objectContaining({ entityType: 'location' })]),
        suggestedTypes: expect.arrayContaining(['character']),
      })
    )
  })

  it('formulaire invalide (nom vide) → createRule non appelé', async () => {
    const user = userEvent.setup()
    const createRule = vi.fn()
    mockStore.mockReturnValue({
      ...makeStoreMock([]),
      createRule,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /ajouter r.gle/i }))
    await user.click(screen.getByRole('button', { name: /sauvegarder/i }))

    expect(createRule).not.toHaveBeenCalled()
  })

  it('formulaire invalide (aucun suggestedType) → createRule non appelé', async () => {
    const user = userEvent.setup()
    const createRule = vi.fn()
    mockStore.mockReturnValue({
      ...makeStoreMock([]),
      createRule,
    } as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /ajouter r.gle/i }))
    await user.type(screen.getByRole('textbox', { name: /nom de la r.gle/i }), 'Ma règle')
    // Aucune checkbox cochée
    await user.click(screen.getByRole('button', { name: /sauvegarder/i }))

    expect(createRule).not.toHaveBeenCalled()
  })

  it('formulaire multi-conditions : clic + Condition ajoute une condition ET / OU', async () => {
    const user = userEvent.setup()
    mockStore.mockReturnValue(makeStoreMock([]) as ReturnType<typeof useContextRulesStore>)

    render(<ContextRulesEditor />)
    await user.click(screen.getByRole('button', { name: /ajouter r.gle/i }))

    // Par défaut : 1 select type dialogue + 1 select type condition
    expect(screen.getAllByRole('combobox')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: /\+ condition/i }))

    // Maintenant : 1 type dialogue + 2 types condition + 1 opérateur
    expect(screen.getAllByRole('combobox')).toHaveLength(4)
    expect(screen.getByRole('combobox', { name: /op.rateur de conditions/i })).toBeInTheDocument()
  })
})
