/**
 * Tests du modal d'édition de template.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import {
  TEMPLATE_GUEST_TEXT,
  TEMPLATE_NAME_REQUIRED,
  TEMPLATE_TEXT_SAVE_DELAY_MS,
  TemplateEditorModal,
} from '../components/generation/TemplateEditorModal'
import { useAuthStore } from '../store/authStore'
import { useTemplateStore } from '../store/templateStore'
import type { Template } from '../types/template'
import * as graphAPI from '../api/graph'

vi.mock('../store/templateStore')

const mockGetContextDroppingRules = vi.fn()

vi.mock('../api/graph', () => ({
  getContextDroppingRules: (...args: unknown[]) => mockGetContextDroppingRules(...args),
  putContextDroppingRules: vi.fn(),
}))

vi.mock('../api/templates', () => ({
  listTemplateVersionsApi: (...args: unknown[]) => mockListVersions(...args),
  restoreTemplateVersionApi: (...args: unknown[]) => mockRestore(...args),
}))

const mockListVersions = vi.fn()
const mockRestore = vi.fn()

vi.mock('../components/graph/ContextDroppingRulesEditor', () => ({
  ContextDroppingRulesEditor: () => <div data-testid="context-dropping-rules-form" />,
}))

const mockToast = vi.fn()

vi.mock('../components/shared', () => ({
  useToast: () => mockToast,
}))

vi.mock('../theme', () => ({
  theme: {
    background: { primary: '#000', secondary: '#111', panel: '#222' },
    text: { primary: '#fff', secondary: '#ccc' },
    border: { primary: '#444', secondary: '#333' },
    button: {
      default: { background: '#333', color: '#fff' },
      primary: { background: '#007bff', color: '#fff' },
    },
    state: {
      error: { color: '#dc3545', background: '#3a1a1a', border: '#ff4444' },
      success: { color: '#28a745' },
      info: { color: '#17a2b8' },
      warning: { color: '#ffc107' },
    },
  },
}))

const sampleTemplate: Template = {
  id: 'tpl-001',
  name: 'Template test',
  description: 'Desc',
  category: 'Confrontation',
  icon: '⚔️',
  metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T11:00:00Z' },
  history: [
    { at: '2026-08-16T10:00:00Z', action: 'created' },
    { at: '2026-08-16T11:00:00Z', action: 'updated' },
  ],
  configuration: {
    characters: ['char-alpha'],
    locations: ['loc-alpha'],
    region: 'loc-alpha',
    sceneType: 'Generic',
    instructions: 'Brief figé',
    llmModel: 'gpt-5.6-terra',
    llmProvider: 'openai',
  },
}

describe('TemplateEditorModal', () => {
  const mockUpdateTemplate = vi.fn()
  const mockOnClose = vi.fn()
  const mockCaptureSnapshot = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer' } as never })
    mockUpdateTemplate.mockResolvedValue({ warnings: [] })
    mockListVersions.mockResolvedValue([])
    mockGetContextDroppingRules.mockResolvedValue({
      rules_profile: 'strict',
      tolerance: null,
      mandatory_info: [],
      dialogue_type_overrides: {},
      schema_version: '1.0',
    })
    mockCaptureSnapshot.mockReturnValue({
      ...sampleTemplate.configuration,
      instructions: 'Nouveau brief',
      characters: ['char-beta'],
    })
    ;(useTemplateStore as unknown as Mock).mockImplementation(
      (selector: (state: { updateTemplate: typeof mockUpdateTemplate }) => unknown) =>
        selector({ updateTemplate: mockUpdateTemplate })
    )
  })

  it('préremplit les champs et affiche la timeline', () => {
    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    expect(screen.getByTestId('template-edit-name')).toHaveValue('Template test')
    expect(screen.getByTestId('template-edit-description')).toHaveValue('Desc')
    expect(screen.getByTestId('template-edit-category')).toHaveValue('Confrontation')
    expect(screen.getByTestId('template-edit-icon')).toHaveValue('⚔️')
    expect(screen.getByTestId('template-edit-instructions')).toHaveValue('Brief figé')
    expect(screen.getAllByTestId('template-history-entry')).toHaveLength(2)
    expect(screen.getByTestId('template-editor-history')).toHaveTextContent(/Modifié le/)
  })

  it('renomme : le PUT part 800 ms après la dernière frappe, même id, sans bouton Enregistrer', async () => {
    vi.useFakeTimers()
    try {
      render(
        <TemplateEditorModal
          isOpen
          template={sampleTemplate}
          captureSnapshot={mockCaptureSnapshot}
          onClose={mockOnClose}
        />
      )
      expect(screen.queryByTestId('template-editor-save-btn')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()

      fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renomm' } })
      fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renommé' } })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(TEMPLATE_TEXT_SAVE_DELAY_MS - 10)
      })
      expect(mockUpdateTemplate).not.toHaveBeenCalled()
      expect(screen.getByTestId('template-editor-save-state')).toHaveTextContent('ENREGISTREMENT…')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20)
      })
      expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)
      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        'tpl-001',
        expect.objectContaining({
          name: 'Renommé',
          configuration: expect.objectContaining({ instructions: 'Brief figé' }),
        })
      )
      expect(screen.getByTestId('template-editor-save-state')).toHaveTextContent(/ENREGISTRÉ · \d\d:\d\d/)
      expect(mockOnClose).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('enregistre au blur sans attendre les 800 ms', async () => {
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-instructions'), { target: { value: 'Brief neuf' } })
    fireEvent.blur(screen.getByTestId('template-edit-instructions'))
    await waitFor(() => {
      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        'tpl-001',
        expect.objectContaining({ configuration: expect.objectContaining({ instructions: 'Brief neuf' }) })
      )
    })
    expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)
  })

  it('« Fermer » enregistre ce qui reste puis ferme', async () => {
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-description'), { target: { value: 'Autre desc' } })
    fireEvent.click(screen.getByTestId('template-editor-close-btn'))
    expect(mockOnClose).toHaveBeenCalled()
    await waitFor(() => {
      expect(mockUpdateTemplate).toHaveBeenCalledWith('tpl-001', expect.objectContaining({ description: 'Autre desc' }))
    })
  })

  it('nom vide : « Fermer », ÉCHAP et le fond laissent la fenêtre ouverte, l’erreur en place', async () => {
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-description'), { target: { value: 'Gardée' } })
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: '' } })
    fireEvent.click(screen.getByTestId('template-editor-close-btn'))
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('template-editor-modal'))
    expect(mockOnClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('template-edit-name-error')).toHaveTextContent(TEMPLATE_NAME_REQUIRED)
    expect(screen.getByTestId('template-edit-description')).toHaveValue('Gardée')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(mockUpdateTemplate).not.toHaveBeenCalled()
  })

  it('échec après « Fermer » : dit par un toast', async () => {
    mockUpdateTemplate.mockRejectedValueOnce(new Error('Serveur indisponible'))
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renommé' } })
    fireEvent.click(screen.getByTestId('template-editor-close-btn'))
    expect(mockOnClose).toHaveBeenCalled()
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith('Template non enregistré : Serveur indisponible', 'error')
    )
  })

  it('frappe puis fenêtre démontée avant les 800 ms : la saisie part', async () => {
    const { unmount } = render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Avant de partir' } })
    unmount()
    await waitFor(() =>
      expect(mockUpdateTemplate).toHaveBeenCalledWith('tpl-001', expect.objectContaining({ name: 'Avant de partir' }))
    )
  })

  it('après un enregistrement, versions et historique sont relus : « Restaurer » est proposé aussitôt', async () => {
    mockListVersions
      .mockResolvedValueOnce([])
      .mockResolvedValue([{ id: 'v1', name: 'Template test', at: '2026-08-16T11:00:00Z' }])
    mockUpdateTemplate.mockResolvedValueOnce({
      warnings: [],
      template: {
        ...sampleTemplate,
        name: 'Renommé',
        history: [...(sampleTemplate.history ?? []), { at: '2026-08-17T09:00:00Z', action: 'updated' }],
      },
    })
    render(<TemplateEditorModal isOpen template={sampleTemplate} onClose={mockOnClose} />)
    await waitFor(() => expect(mockListVersions).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('template-version-restore-v1')).not.toBeInTheDocument()

    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renommé' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(await screen.findByTestId('template-version-restore-v1')).toBeInTheDocument()
    expect(mockListVersions).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('template-editor-history').textContent).toMatch(/17 août 2026/)
  })

  it('« Restaurer » pendant un PUT en vol : la file est vidée, le PUT fini d’abord, la version l’emporte', async () => {
    mockListVersions.mockResolvedValue([{ id: 'v1', name: 'Ancien nom', at: '2026-08-16T09:00:00Z' }])
    let resolveUpdate: ((value: { warnings: string[] }) => void) | undefined
    mockUpdateTemplate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve
        })
    )
    mockRestore.mockResolvedValue({ ...sampleTemplate, name: 'Ancien nom', warnings: [] })
    render(<TemplateEditorModal isOpen template={sampleTemplate} onClose={mockOnClose} />)
    const restore = await screen.findByTestId('template-version-restore-v1')

    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Un' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    // Seconde frappe mise en file derrière le PUT en vol.
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Deux' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)

    fireEvent.click(restore)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockRestore).not.toHaveBeenCalled()

    await act(async () => {
      resolveUpdate?.({ warnings: [] })
    })
    await waitFor(() => expect(mockRestore).toHaveBeenCalledWith('tpl-001', 'v1'))
    await waitFor(() => expect(screen.getByTestId('template-edit-name')).toHaveValue('Ancien nom'))
    // La frappe en file ne repart pas, et la version restaurée est l'état enregistré.
    expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)
  })

  it('nom vide : dit en place, aucun envoi', async () => {
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: '   ' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(screen.getByTestId('template-edit-name-error')).toHaveTextContent(TEMPLATE_NAME_REQUIRED)
    expect(screen.getByTestId('template-editor-save-state')).toHaveTextContent('NON ENREGISTRÉ')
    fireEvent.click(screen.getByTestId('template-editor-close-btn'))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(mockUpdateTemplate).not.toHaveBeenCalled()
  })

  it('échec : NON ENREGISTRÉ avec la raison, saisie gardée, renvoi au blur', async () => {
    mockUpdateTemplate.mockRejectedValueOnce(new Error('Serveur indisponible'))
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renommé' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    await waitFor(() =>
      expect(screen.getByTestId('template-editor-save-state')).toHaveTextContent('NON ENREGISTRÉ · Serveur indisponible')
    )
    expect(screen.getByTestId('template-edit-name')).toHaveValue('Renommé')
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    await waitFor(() => expect(mockUpdateTemplate).toHaveBeenCalledTimes(2))
  })

  it('remplace le snapshot par la config actuelle et l’enregistre aussitôt', async () => {
    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    fireEvent.click(screen.getByTestId('template-editor-replace-snapshot-btn'))
    expect(screen.getByTestId('template-edit-instructions')).toHaveValue('Nouveau brief')
    expect(screen.getByTestId('template-edit-preview')).toHaveTextContent('char-beta')

    await waitFor(() => {
      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        'tpl-001',
        expect.objectContaining({
          configuration: expect.objectContaining({
            instructions: 'Nouveau brief',
            characters: ['char-beta'],
          }),
        }),
      )
    })
  })

  it('sans captureSnapshot (écran Profils d’auteur) : pas de « Remplacer par la config actuelle »', () => {
    render(<TemplateEditorModal isOpen template={sampleTemplate} onClose={mockOnClose} />)
    expect(screen.queryByTestId('template-editor-replace-snapshot-btn')).not.toBeInTheDocument()
  })

  it('un seul PUT à la fois : la frappe pendant l’envoi part après lui', async () => {
    let resolveUpdate: ((value: { warnings: string[] }) => void) | undefined
    mockUpdateTemplate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve
        })
    )

    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Un' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Deux' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(mockUpdateTemplate).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveUpdate?.({ warnings: [] })
    })
    await waitFor(() => expect(mockUpdateTemplate).toHaveBeenCalledTimes(2))
    expect(mockUpdateTemplate).toHaveBeenLastCalledWith('tpl-001', expect.objectContaining({ name: 'Deux' }))
  })

  it('invité : la fenêtre le dit, aucun champ éditable ni bouton d’écriture', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest' } as never })
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} captureSnapshot={mockCaptureSnapshot} onClose={mockOnClose} />
    )
    expect(screen.getByTestId('template-editor-guest')).toHaveTextContent(TEMPLATE_GUEST_TEXT)
    for (const id of ['template-edit-name', 'template-edit-description', 'template-edit-category', 'template-edit-icon', 'template-edit-instructions']) {
      expect(screen.getByTestId(id)).toHaveAttribute('readonly')
    }
    expect(screen.queryByTestId('template-editor-replace-snapshot-btn')).not.toBeInTheDocument()
    expect(screen.queryByTestId('template-editor-customize-rules-btn')).not.toBeInTheDocument()
    expect(screen.queryByTestId('template-editor-save-state')).not.toBeInTheDocument()
    expect(screen.getByText('LECTURE SEULE · INVITÉ')).toBeInTheDocument()
  })

  it('ferme le modal sur Escape', () => {
    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(mockOnClose).toHaveBeenCalled()
  })

  it('hérite 4.10 et n’ajoute pas la clé tant qu’on ne personnalise pas', async () => {
    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    expect(screen.getByTestId('template-editor-rules-inherit')).toBeInTheDocument()
    expect(screen.queryByTestId('context-dropping-rules-form')).not.toBeInTheDocument()

    fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Renommé' } })
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    await waitFor(() => {
      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        'tpl-001',
        expect.objectContaining({
          configuration: expect.not.objectContaining({
            contextDroppingRules: expect.anything(),
          }),
        }),
      )
    })
    expect(mockGetContextDroppingRules).not.toHaveBeenCalled()
    expect(graphAPI.putContextDroppingRules).not.toHaveBeenCalled()
  })

  it('Personnaliser charge une copie GET 4.10 sans PUT global', async () => {
    render(
      <TemplateEditorModal
        isOpen
        template={sampleTemplate}
        captureSnapshot={mockCaptureSnapshot}
        onClose={mockOnClose}
      />
    )

    fireEvent.click(screen.getByTestId('template-editor-customize-rules-btn'))
    expect(await screen.findByTestId('context-dropping-rules-form')).toBeInTheDocument()
    expect(mockGetContextDroppingRules).toHaveBeenCalled()

    // Les règles s'enregistrent au changement.
    await waitFor(() => {
      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        'tpl-001',
        expect.objectContaining({
          configuration: expect.objectContaining({
            contextDroppingRules: expect.objectContaining({ rules_profile: 'strict' }),
          }),
        }),
      )
    })
  })

  it('Restaurer : la version revient dans les champs et la fenêtre reste ouverte', async () => {
    mockListVersions.mockResolvedValue([{ id: 'v1', name: 'Ancien nom', at: '2026-08-16T09:00:00Z' }])
    mockRestore.mockResolvedValue({
      ...sampleTemplate,
      name: 'Ancien nom',
      configuration: { ...sampleTemplate.configuration, instructions: 'Ancien brief' },
      warnings: [],
    })
    const onSaved = vi.fn()
    render(
      <TemplateEditorModal isOpen template={sampleTemplate} onClose={mockOnClose} onSaved={onSaved} />
    )
    fireEvent.click(await screen.findByTestId('template-version-restore-v1'))
    await waitFor(() => expect(screen.getByTestId('template-edit-name')).toHaveValue('Ancien nom'))
    expect(mockRestore).toHaveBeenCalledWith('tpl-001', 'v1')
    expect(screen.getByTestId('template-edit-instructions')).toHaveValue('Ancien brief')
    expect(screen.getByTestId('template-editor-save-state')).toHaveTextContent(/ENREGISTRÉ · /)
    expect(onSaved).toHaveBeenCalled()
    expect(mockOnClose).not.toHaveBeenCalled()
    // La version restaurée est déjà sur le serveur : rien ne repart.
    fireEvent.blur(screen.getByTestId('template-edit-name'))
    expect(mockUpdateTemplate).not.toHaveBeenCalled()
  })
})
